import { keepLeftBranchOf } from "./cleanup.js";
import { dependencyProblem, stackOn } from "./dependencies.js";
import type { Finish } from "./finish.js";
import { limitStop, preflightInput, waitingForJudge } from "./loop-helpers.js";
import { catchUp, mayRepush, syncDevelop } from "./repush.js";
import type { createWaiting } from "./waiting.js";
import type { RunContext } from "./run-context.js";
import type { CardSteps } from "./schedule.js";
import type { CardState, StopReason } from "./types.js";

export type Gate = ReturnType<typeof createGate>;

/** Moves a branch an earlier run left under this card's name out of the way, as a tag. */
function createClearLeftBranch(ctx: RunContext) {
  const { deps, input, state, base, turns, note } = ctx;
  return async (cs: CardState): Promise<void> => {
    const tag = await turns.git(() =>
      keepLeftBranchOf(deps.pipeline, cs, {
        repoPath: input.repoPath,
        base,
        runId: state.runId,
      }),
    );
    if (tag)
      note(
        cs.card.cardId,
        `kept the earlier card/${cs.card.cardId} as tag ${tag}`,
      );
  };
}

/** Each card says once why it waits, not at every look. */
function createWaits(note: RunContext["note"]) {
  const told = new Set<CardState>();
  return (cs: CardState, why: string): "wait" => {
    if (!told.has(cs)) note(cs.card.cardId, `waits to start: ${why}`);
    told.add(cs);
    return "wait";
  };
}

/** Brings the base up to date with GitHub once, before the first card. */
function createSyncBase(ctx: RunContext) {
  const { deps, input, state, base, integration, turns } = ctx;
  let synced = false;
  return async (): Promise<StopReason | undefined> => {
    if (synced) return undefined;
    synced = true;
    if (!mayRepush(base, integration)) {
      await turns.git(() => catchUp(deps.pipeline.git, input.repoPath, base));
      return undefined;
    }
    const sync = await turns.git(() =>
      syncDevelop(deps.pipeline.git, {
        repoPath: input.repoPath,
        base,
        fastForward: true,
        integration,
      }),
    );
    if (sync.status !== "diverged" && sync.status !== "fetch-failed")
      return undefined;
    state.stopDetail = sync.detail;
    return "develop-hold";
  };
}

/** Everything between a card's turn and its work: the run's limits, its parents, preflight. */
export function createGate(
  ctx: RunContext,
  { holdWithoutRun }: Finish,
  waiting: ReturnType<typeof createWaiting>,
) {
  const { deps, input, state, base, turns, care } = ctx;
  const { now, note, preflight, sessionStart } = ctx;

  const checkBefore = (cs: CardState, going: readonly CardState[]) =>
    turns.git(() =>
      preflight(preflightInput(input, base, state, cs, going.length)),
    );

  const waits = createWaits(note);
  const preflightCard: CardSteps["gate"] = async (cs, going) => {
    for (let attempt = 0; ; attempt++) {
      const pf = await checkBefore(cs, going);
      if (pf.ok) return undefined;
      const failed = pf.results.filter((r) => r.status === "fail");
      if (failed.some((r) => r.spent)) return "later";
      // The cards going take the slot: when they end there may be one.
      const noSlot = failed.find((r) => r.id === "slots");
      if (going.length > 0 && noSlot) return waits(cs, noSlot.reason);
      const detail = failed.map((r) => `${r.id}: ${r.reason}`).join("; ");
      const card = failed.find((r) => r.id === "card");
      if (card) {
        await holdWithoutRun(cs, {
          kind: "held",
          reason: "card-refused",
          detail: `${card.id}: ${card.reason}`,
        });
        return "skip";
      }
      if (attempt > 0) {
        await holdWithoutRun(cs, { kind: "held", reason: "preflight", detail });
        return "skip";
      }
      note(cs.card.cardId, `preflight: ${detail}`);
      await care.recoverMachine(cs, {
        dirty: failed.some((r) => r.id === "clean-checkout"),
        noSlot: failed.some((r) => r.id === "slots"),
      });
    }
  };

  const syncBase = createSyncBase(ctx);

  const beforeCard: CardSteps["beforeCard"] = async (rec, going) => {
    if (rec === "hold") return { stop: "develop-hold" };
    // Each of these may still be delivered, so each counts against the card cap.
    const undelivered = new Set([...waitingForJudge(state), ...going]).size;
    const usage = {
      ...state.usage,
      cards: state.usage.cards + undelivered,
    };
    const stop =
      limitStop(
        input.limits,
        { ...state, usage },
        now() - sessionStart - ctx.idle.ms,
      ) ?? (await syncBase());
    if (stop === "card-cap" && going.length > 0) return "wait";
    if (stop) return { stop };
    const failing = await ctx.failingOnBase();
    if (!failing) return undefined;
    state.stopDetail = failing;
    return { stop: "github-failing" };
  };

  const clearLeftBranch = createClearLeftBranch(ctx);

  const gate: CardSteps["gate"] = async (cs, going) => {
    await care.sweepEarlier();
    if (await waiting.atStart(cs, going))
      return waits(cs, "the card now names files of a card that is going");
    const { git } = deps.pipeline;
    const at = { repoPath: input.repoPath, base, cards: state.cards };
    const { on, problem } = await stackOn(git, at, cs);
    const blocked = (await dependencyProblem(git, at, cs)) ?? problem;
    if (on) cs.stackedOn = on;
    if (blocked) {
      await holdWithoutRun(cs, {
        kind: "held",
        reason: "parent-held",
        detail: blocked,
      });
      return "skip";
    }
    const pf = await preflightCard(cs, going);
    if (pf) return pf;
    if (cs.status === "pending" && !cs.answers && !cs.carryOn)
      await clearLeftBranch(cs);
    return undefined;
  };

  const hasRoom: CardSteps["hasRoom"] = async (cs, going) =>
    going.length === 0 ||
    !(await checkBefore(cs, going)).results.some(
      (r) => r.id === "slots" && r.status === "fail",
    );

  return { beforeCard, gate, hasRoom, clearLeftBranch };
}
