import { writeQuestions } from "./answers.js";
import { dependencyProblem } from "./dependencies.js";
import { createFinish, createRecover } from "./finish.js";
import { createGate } from "./gate.js";
import { keptBack, summarize } from "./loop-helpers.js";
import { createRunContext } from "./run-context.js";
import { type CardSteps, judgeAtEnd, perCard } from "./schedule.js";
import type {
  LoopDeps,
  LoopInput,
  RunState,
  RunSummary,
  StopReason,
} from "./types.js";
import { createWork } from "./work.js";

/** Only waits while another card is going, so it never keeps the process alive itself. */
const lanePause = (ms: number) =>
  new Promise<void>((r) => void setTimeout(r, ms).unref());
/** A card that found no room looks again this often: the CPU may only have been busy. */
const ROOM_AGAIN_MS = 60_000;

/**
 * Runs approved cards in up to three lanes, each after the cards it depends on and never
 * beside one whose files in scope overlap its own. What writes the integration branch,
 * the main checkout or refs takes turns; building, checks and reviews go side by side. A
 * held card never stops the run: infrastructure trouble is cleaned up and retried once,
 * then holds only that card; a question or a scope hold also holds the cards that depend
 * on it. The review budget is the owner's reading: when it is full only the cards that end
 * in a pull request are left for the next run. The run stops on a budget (cards, time,
 * usage limit), on cards failing in a row, or when no card is left to run. State goes to disk before and after each step, so `resume` can
 * pick up after a crash. At the end it writes the report and one batched question list.
 */
export async function runLoop(
  deps: LoopDeps,
  input: LoopInput,
  resumeState?: RunState,
): Promise<RunSummary> {
  const ctx = createRunContext(deps, input, resumeState);
  const { state, lanes, base, save, writeReport, emit, records, paths } = ctx;
  const { questionsPath } = paths;
  const finish = createFinish(ctx);
  const gate = createGate(ctx, finish);
  const steps: CardSteps = {
    state,
    lanes,
    pause: () => (deps.wait ?? lanePause)(ROOM_AGAIN_MS),
    recover: createRecover(ctx, finish),
    beforeCard: gate.beforeCard,
    gate: gate.gate,
    hasRoom: gate.hasRoom,
    ...createWork(ctx, finish, gate),
    holdUnfinished: async (cs) =>
      finish.holdWithoutRun(cs, {
        kind: "held",
        reason: "parent-held",
        detail:
          (await dependencyProblem(
            deps.pipeline.git,
            { repoPath: input.repoPath, base, cards: state.cards },
            cs,
          )) ?? "its dependencies did not finish in this run",
      }),
  };

  await save();
  // The answers are in run.json now. Off the list, none can be read as the answer to a
  // later question.
  if (state.cards.some((c) => c.answers))
    await writeQuestions(deps.store, questionsPath, state);
  const stop: StopReason | undefined =
    input.config.review === "end"
      ? await judgeAtEnd(steps)
      : await perCard(steps);

  state.status = stop ? "stopped" : "complete";
  if (stop) state.stopReason = stop;
  if (stop === "review-budget") state.stopDetail = keptBack(state);
  await save();
  await writeReport();
  await writeQuestions(deps.store, questionsPath, state);
  const reason: StopReason = stop ?? "complete";
  emit({ type: "run-stopped", reason });
  await records.flush();
  return summarize(state, reason);
}

/** Picks up a saved run: each card it left unfinished, at the step that one was on. */
export function resume(
  deps: LoopDeps,
  input: LoopInput,
  state: RunState,
): Promise<RunSummary> {
  return runLoop(deps, input, state);
}
