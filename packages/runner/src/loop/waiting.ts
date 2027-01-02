import { parseCard, validateCard } from "@arynbht/operatari-card";

import { reopen } from "./answers.js";
import { dependencyProblem } from "./dependencies.js";
import { scopesOverlap } from "./lanes.js";
import { catchUp, mayRepush, syncDevelop } from "./repush.js";
import type { RunContext } from "./run-context.js";
import type { CardState, LoopCard } from "./types.js";

/** A card file as a run takes it. */
export function loopCard(
  cardPath: string,
  text: string,
): { card: LoopCard; result: ReturnType<typeof validateCard> } {
  const result = validateCard(parseCard(text));
  const { id, filesInScope, dependsOn, risk } = result.card;
  const name = cardPath.slice(cardPath.lastIndexOf("/") + 1);
  return {
    result,
    card: {
      cardId: id ?? name.replace(/\.md$/, ""),
      cardPath,
      cardText: text,
      filesInScope: filesInScope.map((f) => f.replaceAll("\\", "/")),
      ...(dependsOn.length ? { dependsOn } : {}),
      gate: risk === "low" ? "low" : "needs-you",
    },
  };
}

/** How often held cards are looked at again while nothing else happens. */
const LOOK_AGAIN_MS = 5 * 60_000;

/**
 * Cards that wait, kept up to date: each is read again before it starts, since the owner
 * or another card may have changed it since the run began, and one held only because
 * another card wasn't done is taken back in once that card is, in this run or outside it.
 */
export function createWaiting(ctx: RunContext) {
  const { deps, input, state, base, integration, turns, now, note } = ctx;

  /** Reads one card that hasn't started again; what the file says now is what is built. */
  const reread = async (cs: CardState): Promise<void> => {
    if (cs.status !== "pending" || cs.card.fast) return;
    const { cardPath, cardText, cardId } = cs.card;
    const text = await deps.pipeline.fs
      .readText(`${input.repoPath}/${cardPath}`)
      .catch(() => undefined);
    if (text === undefined || text === cardText) return;
    const { card, result } = loopCard(cardPath, text);
    if (card.cardId !== cardId) return;
    // One that no longer reads as a card is refused by preflight, which says why.
    cs.card = result.ok ? card : { ...cs.card, cardText: text };
    note(cardId, "the card changed since the run began; the new text is used");
  };

  const rereadAll = async (): Promise<void> => {
    for (const cs of state.cards) await reread(cs);
  };

  /** Reads a card again as it starts; `wait` when it now meets a card that is going. */
  const atStart = async (
    cs: CardState,
    going: readonly CardState[],
  ): Promise<"wait" | undefined> => {
    await reread(cs);
    const meets = going.some((g) =>
      scopesOverlap(g.card.filesInScope, cs.card.filesInScope),
    );
    return meets ? "wait" : undefined;
  };

  const heldByParent = (c: CardState): boolean =>
    c.status === "done" &&
    c.outcome?.kind === "held" &&
    c.outcome.reason === "parent-held";

  const pull = (): Promise<unknown> =>
    turns.git((): Promise<unknown> => {
      const { git } = deps.pipeline;
      const { repoPath } = input;
      return mayRepush(base, integration)
        ? syncDevelop(git, { repoPath, base, integration, fastForward: true })
        : catchUp(git, repoPath, base);
    });

  let looked = now();
  let ended = 0;
  /**
   * The held cards nothing stands in the way of any more, pending again. Looks when a card
   * has ended since the last time, and otherwise every few minutes.
   */
  const freed = async (): Promise<CardState[]> => {
    if (!state.cards.some(heldByParent)) return [];
    const done = state.cards.filter((c) => c.status === "done").length;
    if (done === ended && now() - looked < LOOK_AGAIN_MS) return [];
    looked = now();
    ended = done;
    await pull();
    const at = { repoPath: input.repoPath, base, cards: state.cards };
    const open: CardState[] = [];
    // In run order, so a card comes after the one that frees it.
    for (const [i, cs] of state.cards.entries()) {
      if (!heldByParent(cs)) continue;
      if (await dependencyProblem(deps.pipeline.git, at, cs, "may-wait"))
        continue;
      const again = reopen(cs);
      state.cards[i] = again;
      open.push(again);
      await reread(again);
      note(cs.card.cardId, "the card it waited for is done, so it goes on");
    }
    return open;
  };

  return { rereadAll, atStart, freed };
}
