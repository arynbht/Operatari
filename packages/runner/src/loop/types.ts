import type {
  CardRunInput,
  CardRunResult,
  FixRoundKind,
  LookFinding,
  LookRole,
  StackedOn,
  Gate,
  Outcome,
  OwnerAnswer,
  PipelineDeps,
  RunEvent,
  StepInKind,
} from "../pipeline/types.js";
import type {
  CardValidator,
  PreflightDeps,
  PreflightInput,
  PreflightReport,
} from "../preflight/types.js";
import type { ReadRemoteChecks } from "../pipeline/remote-checks.js";
import type { BuildResult, CardSession } from "../pipeline/run-card.js";
import type { CleanupResult } from "./cleanup.js";
import type { Leftover, ProcessTable, SweepResult } from "./leftovers.js";

/**
 * Why a run ended. Only a budget (cards, time, review budget, usage limit), cards failing
 * one after another, or having no runnable card ends it; one held card never does.
 */
export type StopReason =
  | "complete"
  | "review-budget"
  | "card-cap"
  | "time-cap"
  | "usage-limit"
  /** Cards in a row failed on their own; the next ones likely would too. */
  | "failing"
  /** Develop diverged from origin, or resume found a merge it may not safely push. */
  | "develop-hold"
  /** GitHub's checks fail on the branch it merges into. */
  | "github-failing"
  /** The owner asked it to finish the cards being worked on and stop. */
  | "asked";

/** One approved card, in run order. `cardText` is kept so a resume can re-run preflight. */
export interface LoopCard {
  cardId: string;
  cardPath: string;
  cardText: string;
  filesInScope: string[];
  gate: Gate;
  /** Card ids that must be merged first (card `depends_on`). */
  dependsOn?: string[];
  /** Written by the fast lane, not committed anywhere yet (see CardRunInput.fast). */
  fast?: true;
}

/**
 * `run` -> (`pre-checked`: built and checked, waiting for the judge, refit 4.18) ->
 * `report` (outcome known, report not yet written) -> `cleanup` -> `done`.
 */
export type CardStep = "run" | "pre-checked" | "report" | "cleanup" | "done";

export interface CardState {
  card: LoopCard;
  status: "pending" | "running" | "done";
  step?: CardStep;
  outcome?: Outcome;
  cleanup?: CleanupResult;
  costUsd?: number;
  fixRounds?: number;
  fixRoundKinds?: FixRoundKind[];
  /** Non-blocking review findings. */
  notes?: string[];
  /** The skills its agents were given; empty when the card names none. */
  skills?: string[];
  lines?: number;
  /** The unmerged card it is built on. */
  stackedOn?: StackedOn;
  /** Builder's questions the owner answered; the card carries on in its own branch. */
  answers?: OwnerAnswer[];
  /** Its agent ran out of time: the next one carries on from the work it left. */
  carryOn?: true;
  /** Added while the run was going, to start once the cards it had then have finished. */
  afterOthers?: true;
  /** Pipeline retries after infrastructure trouble (at most one; preflight recovers once on its own). */
  retries?: number;
  /** Someone had to step in before it finished (how-it-went.ts). */
  helped?: true;
  /** What the loop did to recover from infrastructure trouble, in order. */
  recovered?: string[];
  /** Processes the card left running, and what the sweep found. */
  leftovers?: Leftover[];
  sweep?: SweepResult;
}

/** Which merged cards the full check has covered, and how it last ended. */
export interface FullCheckState {
  /** Merged since the last check. */
  unchecked: string[];
  /** Merged since it last passed: one of them, or two together, broke it. */
  suspects: string[];
  /** The commit it last passed on in this run. */
  passed?: string;
  last?: { ok: boolean; sha: string; minutes: number; tail: string };
}

export interface LastLookState {
  tried: string[];
  findings: LookFinding[];
  /** Branches that conflict with the rest, so nobody looked at them. */
  left: string[];
  costUsd: number;
  minutes: number;
  model?: string;
  /** Why there is no answer. */
  error?: string | undefined;
}

/** A time someone had to act for the run to go on; `cardId` when it was about one card. */
export interface StepIn {
  how: StepInKind;
  cardId?: string;
}

/** `busy`: this computer had no room. `others`: what is left waits for the cards going. */
export type EmptyWhy = "busy" | "others";

/** The content of `.operatari/run.json`. Up to `lanes` cards are `running` at once. */
export interface RunState {
  v: 1;
  runId: string;
  startedAt: number;
  status: "running" | "stopped" | "complete";
  stopReason?: StopReason;
  /** Why, when the reason needs more than its name. */
  stopDetail?: string;
  /**
   * Cards and lines count only cards delivered (merged or PR opened). `agentRamGb` is the
   * most free RAM a card has used this run, measured; preflight needs that much free.
   */
  usage: { cards: number; reviewableLines: number; agentRamGb?: number };
  /** The most cards this run works on at once; a resume keeps it. */
  lanes?: number;
  cards: CardState[];
  /** What the owner decided for every card (`--decide`); a resume keeps and adds to it. */
  decisions?: string[];
  /** Lines of `requests.ndjson` this run has read. */
  requestsRead?: number;
  /** Set while nothing can go on until the owner answers these cards' questions. */
  waitingFor?: string[];
  /** Minutes one agent may take, when operatari.json sets it. */
  agentMinutes?: number;
  /** The full check on the merged code, when the repo has one. */
  fullCheck?: FullCheckState;
  /** What the tester and the attacker tried and found on the whole run's work. */
  lastLook?: Partial<Record<LookRole, LastLookState>>;
  /** Each time someone had to step in, for judging how alone the run could be left. */
  steppedIn?: Array<StepIn & { at: number }>;
  /** What each model ran and cost. */
  models?: Record<string, { runs: number; usd: number }>;
  /** Time spent working, over every session of the run, without waiting for the owner. */
  workedMs?: number;
  /** How long a lane stood empty with cards left, by what kept them from starting. */
  emptyMs?: Partial<Record<EmptyWhy, number>>;
  /** GitHub's checks that fail on the base, in one line, as last seen. */
  githubFails?: string;
  /** Stash entries the runner made of a dirty main checkout; listed for the owner. */
  stashes?: string[];
}

export interface RunSummary {
  stopReason: StopReason;
  usage: RunState["usage"];
  costUsd: number;
  cards: Array<{
    cardId: string;
    outcome: Outcome | { kind: "not-run" };
    cleanup?: CleanupResult | undefined;
  }>;
  state: RunState;
}

/** Writes are atomic (temp file, then rename); reads return undefined for a missing file. */
export interface StateStore {
  writeAtomic(path: string, text: string): Promise<void>;
  readText(path: string): Promise<string | undefined>;
  /** Appends to a local record file (events, metrics); without it, no records are kept. */
  appendText?(path: string, text: string): Promise<void>;
}

export interface LoopInput {
  repoPath: string;
  operatariJsonPath: string;
  cards: LoopCard[];
  /** Same shape as the per-card input's config (risk paths, models, commands). */
  config: CardRunInput["config"];
  limits?: { maxCards?: number; maxMinutes?: number };
  /** Decisions for every card of the run, added to the ones a resumed run has. */
  decisions?: string[];
  /**
   * Read the owner's answers and requests while the run is going. With `stayOpen` it also
   * waits, using no agent, when all that is left needs an answer. Absent: do neither.
   */
  live?: { stayOpen: boolean };
  /** Merge although GitHub's checks fail on the base, as a card that repairs them has to. */
  goOnFailing?: boolean;
  /** The most cards at once, 1 to 3. Default: a resumed run's own, else 3. */
  lanes?: number;
  validator?: CardValidator;
  machineJsonPath?: string;
  platform?: string;
  base?: string;
  /** Default `<repo>/.operatari/run.json`. */
  statePath?: string;
  /** Default `<repo>/.operatari/run-report.md`. */
  reportPath?: string;
  /** Default `<repo>/.operatari/questions.md`: the batched list for the owner. */
  questionsPath?: string;
  runId?: string;
}

export interface LoopDeps {
  pipeline: PipelineDeps;
  preflight: PreflightDeps;
  store: StateStore;
  emit?: (event: RunEvent) => void;
  /** Finds and kills what a card left running; without it, no sweep. */
  procs?: ProcessTable;
  /** Reads GitHub's checks; without it, they are not looked at. */
  readChecks?: ReadRemoteChecks;
  /** Default a real timer. */
  wait?: (ms: number) => Promise<void>;
  /** Test seams: default to the real `runCard`, `buildCard`, `attachCard` and `runPreflight`. */
  runCardFn?: (
    deps: PipelineDeps,
    input: CardRunInput,
  ) => Promise<CardRunResult>;
  buildCardFn?: (
    deps: PipelineDeps,
    input: CardRunInput,
  ) => Promise<BuildResult>;
  attachCardFn?: (
    deps: PipelineDeps,
    input: CardRunInput,
  ) => Promise<CardSession | undefined>;
  preflightFn?: (input: PreflightInput) => Promise<PreflightReport>;
}
