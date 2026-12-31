import type { Outcome } from "../pipeline/types.js";
import {
  cleanupMerged,
  discardCardWork,
  inspectCardBranch,
} from "./cleanup.js";
import { cardLines } from "./loop-helpers.js";
import { repushDevelop } from "./repush.js";
import type { FullCheck } from "./full-check.js";
import type { RunContext } from "./run-context.js";
import type { Recovery } from "./schedule.js";
import type { CardState } from "./types.js";

export type Finish = ReturnType<typeof createFinish>;

/** Ends a card: its report, its cleanup, and what a crashed run left half done. */
export function createFinish(ctx: RunContext, fullCheck: FullCheck) {
  const { deps, input, state, base, integration, turns, records } = ctx;
  const { emit, announce, save, writeReport } = ctx;

  const finishCard = async (cs: CardState): Promise<void> => {
    cs.step = "report";
    await save();
    await writeReport();
    if (cs.outcome?.kind === "merged") {
      cs.step = "cleanup";
      await save();
      const c = await turns.git(() =>
        cleanupMerged(
          deps.pipeline.git,
          { repoPath: input.repoPath, cardId: cs.card.cardId, base },
          deps.pipeline.fs,
        ),
      );
      cs.cleanup = c;
      emit({
        type: "cleanup",
        cardId: cs.card.cardId,
        status: c.status,
        detail: c.detail,
      });
    }
    cs.step = "done";
    cs.status = "done";
    await save();
    await writeReport();
    if (input.live) await ctx.writeQuestions();
  };

  const holdWithoutRun = async (cs: CardState, o: Outcome): Promise<void> => {
    cs.outcome = o;
    announce(cs.card.cardId, o);
    cs.status = "done";
    await finishCard(cs);
  };

  const repush = async (cs: CardState, sha: string): Promise<boolean> => {
    const r = await turns.git(() =>
      repushDevelop(deps.pipeline.git, {
        repoPath: input.repoPath,
        base,
        mergeSha: sha,
        integration,
      }),
    );
    if (r.status === "pushed" || r.status === "already-pushed") return true;
    cs.step = "cleanup";
    cs.cleanup = { status: "paused", steps: [], detail: r.detail };
    emit({
      type: "cleanup",
      cardId: cs.card.cardId,
      status: "paused",
      detail: r.detail,
    });
    await save();
    await writeReport();
    return false;
  };

  const countDelivered = (cs: CardState): void => {
    records.delivered(cs);
    if (cs.outcome?.kind === "merged") fullCheck.merged(cs);
    state.usage.cards += 1;
    state.usage.reviewableLines += cs.lines ?? 0;
  };

  /** Drops unfinished work before a rebuild; one that carries on keeps its own. */
  const dropWork = async (cs: CardState): Promise<void> => {
    if (cs.answers || cs.carryOn) return;
    await turns.git(() =>
      discardCardWork(
        deps.pipeline.git,
        input.repoPath,
        cs.card.cardId,
        deps.pipeline.fs,
      ),
    );
  };

  return {
    finishCard,
    holdWithoutRun,
    repush,
    countDelivered,
    dropWork,
  };
}

/** Picks up a card a crashed run left running, at the step that one was on. */
export function createRecover(ctx: RunContext, finish: Finish) {
  const { deps, input, base, announce, save } = ctx;
  const { finishCard, repush, countDelivered, dropWork } = finish;
  const recover = async (cs: CardState): Promise<Recovery> => {
    if (cs.step === "report" || cs.step === "cleanup") {
      if (cs.outcome?.kind === "merged" && !(await repush(cs, cs.outcome.sha)))
        return "hold";
      await finishCard(cs);
      return "finished";
    }
    const b = await inspectCardBranch(
      deps.pipeline.git,
      input.repoPath,
      cs.card.cardId,
      base,
    );
    if (b.state === "merged") {
      cs.outcome = { kind: "merged", sha: b.sha };
      if (!(await repush(cs, b.sha))) return "hold";
      cs.lines = await cardLines(deps.pipeline.git, input.repoPath, base, cs);
      countDelivered(cs);
      announce(cs.card.cardId, cs.outcome);
      await finishCard(cs);
      return "finished";
    }
    if (cs.step === "pre-checked") return "judge";
    if (b.state === "unmerged") await dropWork(cs);
    delete cs.outcome;
    cs.status = "pending";
    delete cs.step;
    await save();
    return "restart";
  };

  return recover;
}
