import { mergeLow } from "../pipeline/merge-low.js";
import {
  attachCard,
  buildCard,
  runCard,
  type BuildResult,
  type CardSession,
} from "../pipeline/run-card.js";
import type { CardRunResult } from "../pipeline/types.js";
import { inspectCardBranch } from "./cleanup.js";
import type { Finish } from "./finish.js";
import type { Gate } from "./gate.js";
import { cardLines, delivered, isFailure } from "./loop-helpers.js";
import { retryInfra, type RetryContext } from "./retry.js";
import type { RunContext } from "./run-context.js";
import type { CardState, StopReason } from "./types.js";
import type { createWaiting } from "./waiting.js";

/** This many failed cards one after another end the run: the fault is likely not theirs. */
const MAX_IN_A_ROW = 3;

/** The one retry after infrastructure trouble, on this run's machine and repo. */
function retryContext(
  ctx: RunContext,
  { repush }: Finish,
  { clearLeftBranch }: Gate,
  how: Pick<RetryContext, "attach" | "rebuild">,
): RetryContext {
  const { deps, input, base, integration, turns, care, announce } = ctx;
  return {
    announce,
    inspect: (cs) =>
      inspectCardBranch(
        deps.pipeline.git,
        input.repoPath,
        cs.card.cardId,
        base,
      ),
    repush,
    recoverMachine: async (cs, drop) => {
      if (drop && cs.answers) await clearLeftBranch(cs);
      await care.recoverMachine(cs, {
        dirty: await care.mainCheckoutDirty(),
        ...(drop && !cs.answers ? { dropWork: true } : {}),
      });
    },
    mergeLow: (cs) => {
      const branch = `card/${cs.card.cardId}`;
      const { git } = deps.pipeline;
      return turns.deliver(() =>
        turns.git(async () => {
          const has = ["merge-base", "--is-ancestor", base, branch];
          return (await git.run(has, input.repoPath)).code === 0
            ? mergeLow(deps.pipeline, input.repoPath, branch, base, integration)
            : undefined;
        }),
      );
    },
    ...how,
  };
}

/** A card's work, from its start to its outcome. */
export function createWork(
  ctx: RunContext,
  finish: Finish,
  gate: Gate,
  waiting: ReturnType<typeof createWaiting>,
) {
  const { deps, input, state, base, care, note, announce } = ctx;
  const { emit, save, writeReport, pipelineFor, cardInput } = ctx;
  const { finishCard, countDelivered, dropWork } = finish;
  const runCardFn = deps.runCardFn ?? runCard;
  const buildFn = deps.buildCardFn ?? buildCard;
  const attachFn = deps.attachCardFn ?? attachCard;
  const sessions = new Map<string, CardSession>();

  const runOnce = (cs: CardState): Promise<CardRunResult> =>
    care.watch(cs, () => runCardFn(pipelineFor(cs), cardInput(cs)));

  const retryCtx = retryContext(ctx, finish, gate, {
    attach: (cs) => attachFn(pipelineFor(cs), cardInput(cs)),
    rebuild: runOnce,
  });
  const retry = (cs: CardState, first: CardRunResult) =>
    retryInfra(retryCtx, cs, first);

  const markRunning = async (cs: CardState): Promise<void> => {
    cs.status = "running";
    cs.step = "run";
    await save();
    emit({ type: "card-started", cardId: cs.card.cardId });
  };

  const leaveRunningForResume = async (): Promise<{ stop: StopReason }> => {
    await save();
    await writeReport();
    return { stop: "usage-limit" };
  };

  let inARow = 0;
  const settle = async (
    cs: CardState,
    { result, spent }: { result: CardRunResult; spent: number },
  ): Promise<{ stop?: StopReason }> => {
    const { cardId } = cs.card;
    sessions.delete(cardId);
    cs.outcome = result.outcome;
    cs.costUsd = (cs.costUsd ?? 0) + spent;
    cs.fixRounds = result.fixRounds;
    if (result.fixRoundKinds) cs.fixRoundKinds = result.fixRoundKinds;
    if (result.notes) cs.notes = result.notes;
    if (result.skills) cs.skills = result.skills;
    announce(cardId, result.outcome);
    if (
      result.outcome.kind === "stopped" &&
      result.outcome.reason === "usage-limit"
    )
      return leaveRunningForResume();
    cs.lines = await cardLines(deps.pipeline.git, input.repoPath, base, cs);
    if (delivered(cs.outcome)) countDelivered(cs);
    await finishCard(cs);
    await waiting.rereadAll();
    if (!isFailure(cs.outcome)) inARow = 0;
    else if (++inARow >= MAX_IN_A_ROW) {
      state.stopDetail = `${inARow} cards in a row failed; the last was ${cardId}`;
      return { stop: "failing" };
    }
    return {};
  };

  const execCard = async (cs: CardState): Promise<{ stop?: StopReason }> => {
    await markRunning(cs);
    return settle(cs, await retry(cs, await runOnce(cs)));
  };

  const execBuild = async (cs: CardState): Promise<{ stop?: StopReason }> => {
    await markRunning(cs);
    const b: BuildResult = await care.watch(cs, () =>
      buildFn(pipelineFor(cs), cardInput(cs)),
    );
    if (b.stage === "done") return settle(cs, await retry(cs, b.result));
    sessions.set(cs.card.cardId, b.session);
    cs.step = "pre-checked";
    await save();
    await writeReport();
    return {};
  };

  const execJudge = async (cs: CardState): Promise<{ stop?: StopReason }> => {
    await care.sweepEarlier();
    const s =
      sessions.get(cs.card.cardId) ??
      (await attachFn(pipelineFor(cs), cardInput(cs)));
    if (!s) {
      note(cs.card.cardId, "its worktree is gone; building it again");
      await dropWork(cs);
      await markRunning(cs);
      return settle(cs, await retry(cs, await runOnce(cs)));
    }
    const r = await care.watch(cs, () => s.judgeAndDeliver());
    return settle(cs, await retry(cs, r));
  };

  return { execCard, execBuild, execJudge };
}
