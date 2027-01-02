import { emitSafely } from "../pipeline/emit.js";
import { createTurn, createTurns } from "../pipeline/turns.js";
import type {
  CardRunInput,
  Outcome,
  PipelineDeps,
  RunEvent,
} from "../pipeline/types.js";
import type { PreflightInput } from "../preflight/types.js";
import { runPreflight } from "../preflight/run.js";
import { writeQuestions } from "./answers.js";
import { countModel, stepIn } from "./how-it-went.js";
import { MAX_LANES } from "./lanes.js";
import {
  announceOutcome,
  cardRunInput,
  freshState,
  loopPaths,
} from "./loop-helpers.js";
import { createGithubWatch } from "./github-watch.js";
import { createRecords } from "./records.js";
import { createMachineCare } from "./recovery.js";
import { renderReport } from "./report.js";
import { REPUSH_BRANCH } from "./repush.js";
import type {
  CardState,
  LoopDeps,
  LoopInput,
  RunState,
  StepIn,
} from "./types.js";

const realWait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What every part of one run shares: its state, how it is saved and told, and its machine. */
export type RunContext = ReturnType<typeof createRunContext>;

/** Puts the state of a new or resumed run in motion; how many cards go at once. */
function setGoing(state: RunState, input: LoopInput): number {
  state.status = "running";
  const lanes = Math.min(
    MAX_LANES,
    Math.max(1, input.lanes ?? state.lanes ?? MAX_LANES),
  );
  state.lanes = lanes;
  if (input.decisions?.length)
    state.decisions = [
      ...new Set([...(state.decisions ?? []), ...input.decisions]),
    ];
  if (input.config.agentMinutes) state.agentMinutes = input.config.agentMinutes;
  else delete state.agentMinutes;
  delete state.waitingFor;
  delete state.stopReason;
  delete state.stopDetail;
  return lanes;
}

/** One write at a time, each of the state as it is by then: two lanes save the same file. */
function createWrites(
  store: LoopDeps["store"],
  state: RunState,
  { statePath, reportPath, questionsPath }: ReturnType<typeof loopPaths>,
) {
  const write = createTurn();
  return {
    save: (): Promise<void> =>
      write(() =>
        store.writeAtomic(statePath, `${JSON.stringify(state, null, 2)}\n`),
      ),
    writeReport: (): Promise<void> =>
      write(() =>
        store.writeAtomic(reportPath, renderReport(state, questionsPath)),
      ),
    writeQuestionList: (): Promise<void> =>
      write(() => writeQuestions(store, questionsPath, state)),
  };
}

export function createRunContext(
  deps: LoopDeps,
  input: LoopInput,
  resumeState: RunState | undefined,
) {
  const now = deps.pipeline.now;
  const wait = deps.wait ?? realWait;
  const integration = input.config.integration ?? REPUSH_BRANCH;
  const base = input.base ?? integration;
  const sessionStart = now();
  const paths = loopPaths(input);
  const state: RunState = resumeState ?? freshState(input, sessionStart);
  const lanes = setGoing(state, input);
  const turns = createTurns();
  const announce = (cardId: string, o: Outcome): void =>
    announceOutcome(emit, cardId, o);
  const records = createRecords({
    store: deps.store,
    repoPath: input.repoPath,
    runId: state.runId,
    now,
  });
  const emit = (event: RunEvent): void => {
    countModel(state, event);
    emitSafely(deps.emit, event);
    records.event(event);
  };
  const steppedIn = (how: StepIn): void => {
    stepIn(state, now(), how);
    emit({ type: "stepped-in", ...how });
  };
  const note = (cardId: string, detail: string): void =>
    emit({ type: "note", cardId, detail });

  const { save, writeReport, writeQuestionList } = createWrites(
    deps.store,
    state,
    paths,
  );
  const care = createMachineCare({
    deps,
    repoPath: input.repoPath,
    state,
    wait,
    note,
    save,
    turns,
  });
  const failingOnBase = createGithubWatch(
    deps.readChecks,
    input,
    { base, integration, now },
    state,
  );
  const asides: Array<Promise<void>> = [];
  const pipelineFor = (cs: CardState): PipelineDeps => ({
    ...deps.pipeline,
    proc: care.procFor(cs.card.cardId),
    asideProc: care.procFor("(none)"),
    aside: (work) => asides.push(work),
    emit,
    turns,
    failingOnBase,
  });
  const preflight =
    deps.preflightFn ??
    ((i: PreflightInput) => runPreflight(deps.preflight, i));
  const cardInput = (cs: CardState): CardRunInput =>
    cardRunInput(input, base, cs, state.decisions);

  return {
    deps,
    input,
    state,
    base,
    integration,
    lanes,
    paths,
    sessionStart,
    now,
    turns,
    records,
    care,
    emit,
    note,
    steppedIn,
    announce,
    save,
    writeReport,
    writeQuestions: writeQuestionList,
    failingOnBase,
    /** Time spent only waiting for the owner, which no time limit counts. */
    idle: { ms: 0 },
    pipelineFor,
    /** Waits for the last cards' sentences, which no card waited for. */
    settleAsides: () => Promise.all(asides),
    preflight,
    cardInput,
  };
}
