import type { LinkFs } from "./link-deps.js";
import type { AgentPermissionsConfig, Role } from "./permissions.js";
import type { Turns } from "./turns.js";
import type {
  GitResult,
  GitRunner,
  OperatariJson,
} from "../preflight/types.js";

export type ProcessResult = GitResult;

export interface ProcessSpec {
  bin: string;
  args: string[];
  cwd: string;
  /** Complete environment of the child (not merged with the parent's). */
  env?: Record<string, string>;
  /** Written to the child's stdin, then closed. */
  input?: string;
  timeoutMs: number;
  /** Told the child's output as it comes. */
  onStdout?: (chunk: string) => void;
  /** Told the child's pid once it starts. */
  onSpawn?: (pid: number) => void;
}

export interface ProcessRunner {
  run(spec: ProcessSpec): Promise<ProcessResult>;
}

export type { Role };

export interface RoleModel {
  model: string;
  effort: string;
}

/** Who looks at a run's work once it is all there (loop/last-look.ts). */
export type LookRole = "tester" | "attacker";

/** `broken` only with `how`: what to do to see it again. */
export interface LookFinding {
  severity: "broken" | "note";
  what: string;
  how: string;
}

/** operatari.json `models.roles`. */
export type RoleModels = Partial<
  Record<
    | Role
    /** Builds the cards where a mistake costs most (builder-model.ts). */
    | "builderHard"
    /** Puts agents' reports into one sentence for the board (narrate.ts). */
    | "narrator"
    | LookRole,
    RoleModel
  >
>;

export type AgentKind =
  "ok" | "usage-limit" | "max-turns" | "timeout" | "error" | "unparseable";

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
}

export interface AgentResult {
  role: Role;
  kind: AgentKind;
  /** The agent's final text (the reviewer's verdict JSON, for one). */
  text: string;
  costUsd: number;
  tokens: TokenUsage;
  turns: number;
  durationMs: number;
  /** The model that did most of the work, as `claude` names it; the one asked for when it doesn't say. */
  model?: string;
  /** Set when kind is not ok. */
  error?: string;
}

export type FindingSeverity = "blocking" | "note";

export interface Finding {
  severity: FindingSeverity;
  /** `path:line` */
  where?: string | undefined;
  /** A failing test or command that shows the problem. */
  evidence?: string | undefined;
  /** The safety-floor rule it breaks (floor.ts); such a finding always blocks. */
  rule?: string | undefined;
  text: string;
}

/** The reviewer's verdict, bound to the commit it read. */
export interface Verdict {
  sha: string;
  approved: boolean;
  findings: Finding[];
}

export type DiffFindingKind =
  | "dependency"
  | "migration"
  | "risk-path"
  | "test-deleted"
  | "test-skipped"
  | "test-updated"
  | "secret"
  | "ci-agent-config"
  /** An ordinary file the card didn't name: no stop, the reviewer asks if the card needs it. */
  | "unnamed"
  /** Another card's file: it is never this card's to change. */
  | "out-of-scope";

export interface DiffFinding {
  kind: DiffFindingKind;
  path: string;
  detail: string;
  /**
   * A risky file the card's Files in scope name: the owner approved it with the card, so
   * it is no stop. The card is delivered as a PR that names it.
   */
  forOwner?: true;
}

export interface CheckRun {
  /** setup, lint, typecheck, tests, e2e, scope, redesign, or a `commands.also` name. */
  id: string;
  ok: boolean;
  /** Failures plus the tail only. */
  tail: string;
  /** True when the repo set this check's command to `[]` (skipped on purpose). */
  skipped?: boolean;
}

export interface ChecksReport {
  ok: boolean;
  runs: CheckRun[];
  /** Diff detectors that mean stop and ask: a risk the card didn't name, a test taken out. */
  stopAndAsk: DiffFinding[];
  /** Findings the card planned (risky files it names): delivered as a PR naming them. */
  forOwner: DiffFinding[];
  /** Older tests the card changed outside its Files in scope: no hold, listed for the owner. */
  olderTests: DiffFinding[];
  /** Ordinary files it changed outside its Files in scope: for the reviewer and the report. */
  unnamed: DiffFinding[];
  /** Other cards' files it changed. */
  outOfScope: DiffFinding[];
}

/** A check of one part of the repo, such as the Rust half of a desktop app. */
export interface PartCheck {
  /** As it is reported: `tests (Rust, src-tauri)`. */
  name: string;
  /** The part's folder, repo-relative; the command runs in it. `.` is the whole repo. */
  dir: string;
  /** `[]`: turned off. */
  run: string[];
}

/** Check commands as argv; each may be overridden from operatari.json. */
export interface CheckCommands {
  lint: string[];
  typecheck: string[];
  tests: string[];
  /** Run after tests, each when the card changed a file in its folder. */
  also?: PartCheck[];
  /** Run in order in the card worktree before lint (compose up, migrate the test database). */
  setup?: string[][];
  /** One end-to-end command, run after tests. Absent: not run. */
  e2e?: string[];
  /** Saves pictures of a finished card (screenshots.ts). Never a check. Absent: not run. */
  screenshots?: string[];
  /** The whole app's check, run on the merged code (loop/full-check.ts). Absent: not run. */
  full?: string[];
}

export type Gate = "low" | "needs-you";

export type HeldReason =
  | "preflight"
  | "card-refused"
  | "worktree-failed"
  | "builder-failed"
  | "stop-and-ask"
  | "builder-question"
  | "out-of-scope"
  | "checks-failed-twice"
  | "review-blocked"
  | "review-unusable"
  | "head-moved-during-review"
  | "merge-conflict"
  | "integration-checks-failed"
  | "develop-not-checked-out"
  | "push-failed"
  | "pr-failed"
  | "over-budget"
  | "parent-held";

/**
 * What kind of problem held a card. Each class has its own handling:
 * - `infra`: the machine or remote, never the card. Clean up, retry once, then hold the card.
 * - `check`, `review`: the builder's. One fix round each, then hold the card.
 * - `scope`: another card's file. Holds with the path named.
 * - `question`: a decision for the owner. Holds the card and its dependents.
 * - `blocked`: a card it depends on is held. Never built without it.
 * A non-blocking review finding is not a hold: it rides along as a note.
 */
export type HoldClass =
  "infra" | "check" | "review" | "scope" | "question" | "blocked";

export type Outcome =
  | { kind: "merged"; sha: string }
  | { kind: "pr-opened"; url: string }
  | { kind: "held"; reason: HeldReason; detail: string }
  | { kind: "stopped"; reason: "usage-limit" | "timeout"; detail: string };

/**
 * `scope`: the diff changed another card's file and the builder takes that back. `integration`:
 * the checks failed once the newest base was merged in.
 */
export type FixRoundKind = "check" | "review" | "scope" | "integration";

export interface CardRunResult {
  cardId: string;
  outcome: Outcome;
  agents: AgentResult[];
  fixRounds: number;
  /** Why each fix round ran, in order. */
  fixRoundKinds?: FixRoundKind[];
  /** Non-blocking review findings: they go in the PR body, never hold the card. */
  notes?: string[];
  /** The skills the card's agents were given; empty when the card names none. */
  skills?: string[];
  /** The commit a reviewer approved, so a failed delivery is retried without a new review. */
  reviewedSha?: string;
  startedAt: number;
  endedAt: number;
}

export interface PrOpener {
  open(args: {
    cwd: string;
    branch: string;
    base: string;
    title: string;
    body: string;
  }): Promise<{ ok: true; url: string } | { ok: false; error: string }>;
}

export interface PipelineDeps {
  git: GitRunner;
  proc: ProcessRunner;
  /** For what may outlive its card: `proc` belongs to the card, and is stopped with it. */
  asideProc?: ProcessRunner;
  /** Told of work the card goes on without, so the run can wait for it before it ends. */
  aside?: (work: Promise<void>) => void;
  fs: {
    readText(path: string): Promise<string>;
    /** Writes a whole file, creating its folder (the fast lane's card). */
    writeText?(path: string, text: string): Promise<void>;
  } & Partial<LinkFs>;
  /** Milliseconds since the epoch. */
  now(): number;
  prs: PrOpener;
  /**
   * What fails among GitHub's checks on the integration branch, in one line; undefined when
   * nothing does or it can't be read. A low card is not merged onto a failing branch.
   */
  failingOnBase?: () => Promise<string | undefined>;
  /** The runner's own environment, to build agent environments from. */
  env: Readonly<Record<string, string | undefined>>;
  /** Optional event hook; a throwing listener never stops a run. */
  emit?: (event: RunEvent) => void;
  /** Shared by the cards of a run that go side by side; absent for a card on its own. */
  turns?: Turns;
}

/** A question a builder stopped on, and the owner's answer in their own words. */
export interface OwnerAnswer {
  question: string;
  answer: string;
}

/** The unmerged card a card is built on, and its pull request. */
export interface StackedOn {
  branch: string;
  url: string;
}

export interface CardRunInput {
  repoPath: string;
  cardId: string;
  /** Repo-relative path of the card (CARD.md in the card's worktree). */
  cardPath: string;
  filesInScope: string[];
  /** The cards it builds on: what their agents noticed goes in its brief. */
  dependsOn?: string[];
  gate: Gate;
  /** What this card's agents already cost in this run (a build before the judge), for the budget. */
  spentUsd?: number;
  /**
   * The fast lane (SCOPE.md): the runner wrote this card itself. Its text is committed as
   * the card branch's first commit, and a diff past the fast-lane size goes to the owner
   * as a PR instead of merging.
   */
  fast?: { cardText: string };
  /**
   * The questions this card stopped on that the owner has answered, oldest first. The
   * card then carries on in the worktree and branch it stopped in.
   */
  answers?: OwnerAnswer[];
  /**
   * Set when the card's last agent ran out of time: it carries on from the commits and
   * files that one left, instead of from nothing.
   */
  carryOn?: true;
  /** What the owner decided for every card of this run, in their own words. */
  decisions?: string[];
  config: Pick<OperatariJson, "riskPaths" | "integration" | "agentEnv"> & {
    models?: { roles?: RoleModels };
    /** operatari.json `budget`: a card whose agents cost more than `cardUsd` holds. */
    budget?: { cardUsd?: number };
    /** operatari.json `agentMinutes`: how long one agent may take. Default 30. */
    agentMinutes?: number;
    /** operatari.json `fullCheckEvery`: merges between two full checks. Default 5. */
    fullCheckEvery?: number;
    /** operatari.json `lastLook`: who looks at the whole run at its end. Default both. */
    lastLook?: LookRole[];
    commands?: Partial<CheckCommands>;
    /** operatari.json `agentPermissions` (see permissions.ts). */
    agentPermissions?: AgentPermissionsConfig;
    /** operatari.json `deliver`. */
    deliver?: "merge" | "pr";
    /** operatari.json `review`: each card judged as soon as it is built (default), or all at the end. */
    review?: "end" | "per-card";
  };
  platform?: string;
  /**
   * Default `develop`. A base other than `config.integration` (default `develop`) is
   * never merged into: every card on it is delivered as a PR.
   */
  base?: string;
  /**
   * Set when a card this one needs is still a pull request: this one is cut from that
   * branch and measured against it, and always ends as a pull request into `base`.
   */
  stackedOn?: StackedOn;
  /** `pr`: a reviewed low card opens a PR instead of merging. Default `merge`. */
  deliver?: "merge" | "pr";
  maxTurns?: { builder: number; reviewer: number };
  /** Over `config.agentMinutes`, for tests. */
  agentTimeoutMs?: number;
  checkTimeoutMs?: number;
}

export type StepInKind = "answer" | "restart" | "retry" | "stop";

export type RunEvent =
  | { type: "card-started"; cardId: string }
  | {
      type: "agent-started";
      cardId: string;
      role: Role;
      /** The model and effort asked for. */
      model: string;
      effort: string;
      /** The skills the card names, which came with the brief; absent when none. */
      skills?: string[];
    }
  | {
      type: "agent-finished";
      cardId: string;
      role: Role;
      kind: AgentKind;
      costUsd: number;
      tokens: TokenUsage;
      turns: number;
      durationMs: number;
      /** The model that ran. */
      model?: string;
    }
  /** What an agent has just started doing. Shown, never kept in the event log. */
  | { type: "agent-doing"; cardId: string; role: Role; text: string }
  /** What an agent reported, in one plain sentence by a cheap model. Decides nothing. */
  | {
      type: "said";
      cardId: string;
      text: string;
      model: string;
      costUsd: number;
      tokens: TokenUsage;
    }
  /** A person had to act for the run to go on. */
  | { type: "stepped-in"; how: StepInKind; cardId?: string }
  | {
      type: "check-finished";
      cardId: string;
      ok: boolean;
      failed: string[];
      /** Checks the repo skipped on purpose (`[]` in operatari.json); absent when none. */
      skipped?: string[];
    }
  | {
      type: "verdict";
      cardId: string;
      approved: boolean;
      blocking: number;
      /** Everything the review found, notes too; absent when it found nothing. */
      findings?: Finding[];
    }
  /** Something an agent saw and left alone; `urgent` is a crash or lost data. */
  | {
      type: "noticed";
      cardId: string;
      by: Role;
      text: string;
      urgent?: boolean;
    }
  | { type: "merged"; cardId: string; sha: string }
  | { type: "pr-opened"; cardId: string; url: string }
  | { type: "held"; cardId: string; reason: string; detail: string }
  | { type: "question"; cardId: string; detail: string }
  | { type: "cleanup"; cardId: string; status: string; detail: string }
  | { type: "note"; cardId: string; detail: string }
  | { type: "usage-warning"; cardId: string; detail: string }
  /** Nothing can go on until the owner answers these cards' questions. */
  | { type: "waiting"; cardIds: string[] }
  /**
   * The repo's full check on the merged code. `cards` are the ones merged since the last
   * check, or since it last passed when it failed; `passed` is the commit it passed on.
   */
  | {
      type: "full-check";
      result: "started" | "passed" | "failed" | "not-run";
      cards: string[];
      sha?: string;
      passed?: string;
      detail?: string;
    }
  /** The tester or the attacker, on everything the run made (loop/last-look.ts). */
  | {
      type: "last-look";
      role: LookRole;
      result: "started" | "finished" | "not-run";
      findings?: LookFinding[];
      costUsd?: number;
      minutes?: number;
      model?: string;
      detail?: string | undefined;
    }
  | { type: "run-stopped"; reason: string; detail?: string };
