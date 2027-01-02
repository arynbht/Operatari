import { applyAnswers, readAnswers, reopen } from "./answers.js";
import { dependents } from "./report.js";
import { newRequests, requestsPath, type RunRequest } from "./requests.js";
import type { RunContext } from "./run-context.js";
import type { News } from "./lanes.js";
import type { createWaiting } from "./waiting.js";
import type { CardState } from "./types.js";

/** How often a run looks for answers and requests. */
export const LOOK_MS = 5_000;
/** An answer counts once it hasn't changed for this long: editors save half a sentence. */
export const STEADY_MS = 60_000;

export type Inbox = ReturnType<typeof createInbox>;

const isHeld = (cs: CardState): boolean =>
  cs.status === "done" && cs.outcome?.kind === "held";

/** Cards held on a builder's question that nobody has answered. */
export const unanswered = (cards: readonly CardState[]): string[] =>
  cards.flatMap(({ card, outcome: o }) =>
    o?.kind === "held" && o.reason === "builder-question" ? [card.cardId] : [],
  );

/** Reads the owner's answers and requests while the run is going, and acts on them. */
export function createInbox(
  ctx: RunContext,
  waiting: ReturnType<typeof createWaiting>,
) {
  const { deps, input, state, paths, now, note, steppedIn, save } = ctx;
  const { questionsPath } = paths;
  const seen = new Map<string, { answer: string; at: number }>();

  const steadyAnswers = (
    text: string | undefined,
    whole: ReadonlySet<string>,
  ): Set<string> => {
    const answers = readAnswers(text, state);
    for (const id of seen.keys()) if (!answers.has(id)) seen.delete(id);
    const steady = new Set<string>();
    for (const [id, answer] of answers) {
      const before = seen.get(id);
      if (whole.has(id)) steady.add(id);
      else if (before?.answer !== answer) seen.set(id, { answer, at: now() });
      else if (now() - before.at >= STEADY_MS) steady.add(id);
    }
    return steady;
  };

  /** Pending again: the answered cards and the ones held behind them. */
  const takeAnswers = (
    text: string | undefined,
    whole: ReadonlySet<string>,
  ): CardState[] => {
    const steady = steadyAnswers(text, whole);
    if (steady.size === 0) return [];
    const before = new Set(state.cards);
    const applied = applyAnswers(state, text, steady);
    state.cards = applied.state.cards;
    for (const { cardId } of applied.answered) {
      seen.delete(cardId);
      steppedIn({ how: "answer", cardId });
      note(cardId, "answered, so it carries on");
    }
    return state.cards.filter((c) => !before.has(c));
  };

  const addCards = (r: RunRequest & { type: "add" }, news: News): void => {
    for (const card of r.cards) {
      const { cardId } = card;
      const at = state.cards.findIndex((c) => c.card.cardId === cardId);
      const old = state.cards[at];
      if (old && !isHeld(old)) {
        note(cardId, "asked for again, but the run has it already");
        continue;
      }
      const cs: CardState = {
        card,
        status: "pending",
        ...(r.now ? {} : { afterOthers: true as const }),
        ...(old?.costUsd ? { costUsd: old.costUsd } : {}),
      };
      const behind = new Set(old ? dependents(state, cardId) : []);
      if (old) state.cards[at] = cs;
      else state.cards.push(cs);
      const freed = state.cards.flatMap((c, i) => {
        const o = c.outcome;
        if (!behind.has(c.card.cardId)) return [];
        if (o?.kind !== "held" || o.reason !== "parent-held") return [];
        const open = reopen(c);
        state.cards[i] = open;
        return [open];
      });
      if (old) steppedIn({ how: "retry", cardId });
      (r.now ? news.first : news.last).push(cs, ...freed);
      note(cardId, old ? "tried again, as you asked" : "added to the run");
    }
  };

  return {
    async take(): Promise<News> {
      const news: News = { first: [], last: [] };
      const asked = newRequests(
        await deps.store.readText(requestsPath(input.repoPath)),
        state,
      );
      const whole = new Set<string>();
      for (const r of asked)
        if (r.type === "add") addCards(r, news);
        else if (r.type === "answered") whole.add(r.cardId);
        else {
          steppedIn({ how: "stop" });
          news.stop = "asked";
        }
      const answered = takeAnswers(
        await deps.store.readText(questionsPath),
        whole,
      );
      news.first.push(...answered);
      const freed = news.stop ? [] : await waiting.freed();
      news.last.push(...freed);
      if (asked.length + answered.length + freed.length > 0) await save();
      // Off the list, so none is read as the answer to a later question.
      if (answered.length > 0) await ctx.writeQuestions();
      return news;
    },
  };
}

/** Whether a card added without "now" still has one of the run's own cards to wait for. */
export const waitsForOthers = (
  cards: readonly CardState[],
  cs: CardState,
  kept: ReadonlySet<CardState>,
): boolean =>
  cs.afterOthers === true &&
  cards.some((c) => !c.afterOthers && c.status !== "done" && !kept.has(c));
