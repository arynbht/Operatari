import { dependencyProblem } from "./dependencies.js";
import { createFinish, createRecover } from "./finish.js";
import { createFullCheck } from "./full-check.js";
import { createLastLook } from "./last-look.js";
import { createGate } from "./gate.js";
import { createInbox, type Inbox, LOOK_MS, unanswered } from "./inbox.js";
import { keptBack, summarize } from "./loop-helpers.js";
import { createRunContext, type RunContext } from "./run-context.js";
import { type CardSteps, judgeAtEnd, perCard } from "./schedule.js";
import type {
  LoopDeps,
  LoopInput,
  RunState,
  RunSummary,
  StopReason,
} from "./types.js";
import { createWaiting } from "./waiting.js";
import { createWork } from "./work.js";

/** Only waits while another card is going, so it never keeps the process alive itself. */
const lanePause = (ms: number) =>
  new Promise<void>((r) => void setTimeout(r, ms).unref());
/** A card that found no room looks again this often: the CPU is mostly busy only for as long
 * as another card's checks run. */
const ROOM_AGAIN_MS = 10_000;
/** Keeps the process alive: nothing else does while the run waits for an answer. */
const openPause = (ms: number) =>
  new Promise<void>((r) => void setTimeout(r, ms));

/**
 * Waits, with no agent running, until the owner answers a question, adds a card or ends
 * the run. `undefined` when there is no question to wait for.
 */
async function waitForOwner(
  ctx: RunContext,
  inbox: Inbox,
): Promise<{ stop?: StopReason } | undefined> {
  const { deps, input, state, now, idle, emit, save } = ctx;
  const cardIds = unanswered(state.cards);
  if (!input.live?.stayOpen || cardIds.length === 0) return undefined;
  state.waitingFor = cardIds;
  await save();
  await ctx.writeReport();
  await ctx.writeQuestions();
  emit({ type: "waiting", cardIds });
  const from = now();
  for (;;) {
    const { first, last, stop } = await inbox.take();
    if (stop || first.length + last.length > 0) {
      idle.ms += now() - from;
      delete state.waitingFor;
      await save();
      return stop ? { stop } : {};
    }
    await (deps.wait ?? openPause)(LOOK_MS);
  }
}

/**
 * Runs approved cards in up to three lanes, each after the cards it depends on and never
 * beside one whose files in scope overlap its own. What writes the integration branch,
 * the main checkout or refs takes turns; building, checks and reviews go side by side. A
 * held card never stops the run: infrastructure trouble is cleaned up and retried once,
 * then holds only that card; a question or a scope hold also holds the cards that depend
 * on it. With `live`, the owner's answers and new cards are taken as they come, and the
 * run stays open while a question waits. The review budget is the owner's reading: when it is full only the cards that end
 * in a pull request are left for the next run. The run stops on a budget (cards, time,
 * usage limit), on cards failing in a row, when GitHub's checks fail on the branch it merges
 * into, or when no card is left to run. State goes to disk before and after each step, so `resume` can
 * pick up after a crash. At the end it writes the report and one batched question list.
 */
export async function runLoop(
  deps: LoopDeps,
  input: LoopInput,
  resumeState?: RunState,
): Promise<RunSummary> {
  const ctx = createRunContext(deps, input, resumeState);
  const { state, lanes, base, save, writeReport, emit, records } = ctx;
  const waiting = createWaiting(ctx);
  const inbox = createInbox(ctx, waiting);
  const fullCheck = createFullCheck(ctx);
  const finish = createFinish(ctx, fullCheck);
  const gate = createGate(ctx, finish, waiting);
  const steps: CardSteps = {
    state,
    lanes,
    pause: () => (deps.wait ?? lanePause)(ROOM_AGAIN_MS),
    whileEmpty: async (why, wait) => {
      const from = ctx.now();
      await wait;
      state.emptyMs = {
        ...state.emptyMs,
        [why]: (state.emptyMs?.[why] ?? 0) + ctx.now() - from,
      };
    },
    recover: createRecover(ctx, finish),
    beforeCard: gate.beforeCard,
    gate: gate.gate,
    hasRoom: gate.hasRoom,
    ...createWork(ctx, finish, gate, waiting),
    ...(input.live
      ? { news: inbox.take, look: () => (deps.wait ?? lanePause)(LOOK_MS) }
      : {}),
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

  if (resumeState) ctx.steppedIn({ how: "restart" });
  await save();
  // The answers are in run.json now. Off the list, none can be read as the answer to a
  // later question.
  if (state.cards.some((c) => c.answers)) await ctx.writeQuestions();
  const cards = input.config.review === "end" ? judgeAtEnd : perCard;
  let stop: StopReason | undefined;
  for (;;) {
    stop = await cards(steps);
    // Too much to read ends the cards that need reading, not a card an answer frees.
    if (stop && stop !== "review-budget") break;
    fullCheck.idle();
    const said = await waitForOwner(ctx, inbox);
    if (said?.stop) stop = said.stop;
    if (!said || said.stop) break;
  }

  await fullCheck.finish();
  await createLastLook(ctx).finish(stop);
  // Every card is done, and what they made together fails on GitHub: that is not complete.
  const failing = stop ? undefined : await ctx.failingOnBase();
  if (failing) {
    stop = "github-failing";
    state.stopDetail = failing;
  }
  await ctx.settleAsides();
  state.workedMs =
    (state.workedMs ?? 0) + ctx.now() - ctx.sessionStart - ctx.idle.ms;
  state.status = stop ? "stopped" : "complete";
  if (stop) state.stopReason = stop;
  if (stop === "review-budget") state.stopDetail = keptBack(state);
  await save();
  await writeReport();
  await ctx.writeQuestions();
  const reason: StopReason = stop ?? "complete";
  emit({
    type: "run-stopped",
    reason,
    ...(state.stopDetail ? { detail: state.stopDetail } : {}),
  });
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
