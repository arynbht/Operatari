import { join } from "node:path";

import { buildAgentEnv } from "../preflight/agent-env.js";
import {
  detectDiffFindings,
  detectRemovedTests,
  detectSecrets,
  detectSkippedTests,
  isTestFile,
  parseNameStatus,
  type ChangedFile,
} from "./diff.js";
import { diffBase } from "./diff-base.js";
import type {
  CheckCommands,
  CheckRun,
  ChecksReport,
  DiffFinding,
  PartCheck,
  PipelineDeps,
} from "./types.js";
import type { OperatariJson } from "../preflight/types.js";
import { shellForm } from "./permissions.js";

/**
 * `pnpm` is pnpm.cmd on Windows. The process runner knows how to run a .cmd there
 * (see process.ts), so the name stays `pnpm.cmd`. Affected tests are those changed
 * since `base`, the branch the card is built on.
 */
export function defaultCommands(
  platform: string,
  base = "develop",
): CheckCommands {
  const pnpm = platform === "win32" ? "pnpm.cmd" : "pnpm";
  return {
    lint: [pnpm, "lint"],
    typecheck: [pnpm, "typecheck"],
    // Affected tests only: vitest picks the tests that import a changed file.
    tests: [pnpm, "vitest", "run", "--changed", base],
  };
}

/**
 * One line per check for the agents' brief, so role files can stay neutral: they say
 * "run the checks the brief lists" instead of naming a package manager (trial F28).
 * `setup` and `e2e` are listed only when operatari.json configures them.
 */
export function describeChecks(
  platform: string,
  commands: Partial<CheckCommands> | undefined,
  base?: string,
): string {
  const cmds = { ...defaultCommands(platform, base), ...commands };
  const line = (id: string, argv: readonly string[]) =>
    `  ${id}: ${argv.length === 0 ? "skipped (not configured)" : shellForm(argv)}`;
  const setup = setupSteps(commands);
  return [
    ...(setup.length > 0
      ? [
          `  setup (in order, before the rest): ${setup.map((s) => s.join(" ")).join("; then ")}`,
        ]
      : []),
    ...(["lint", "typecheck", "tests"] as const).map((id) =>
      line(id, cmds[id]),
    ),
    ...partsOf(commands).map(
      (p) =>
        `${line(p.name, p.run)}${p.dir === "." ? "" : ` (run it in ${p.dir}, when you changed something there)`}`,
    ),
    ...(commands?.e2e ? [line("e2e", commands.e2e)] : []),
  ].join("\n");
}

/** operatari.json `commands.setup`, or none. */
const setupSteps = (
  commands: Partial<CheckCommands> | undefined,
): readonly string[][] =>
  Array.isArray(commands?.setup) ? commands.setup : [];

/** operatari.json `commands.also`, without the ones turned off. */
const partsOf = (commands: Partial<CheckCommands> | undefined): PartCheck[] =>
  (commands?.also ?? []).filter((p) => p.run.length > 0);

/** Files more than one part is built from, whatever folder they are in. */
const SHARED = /\.(?:sql|proto|graphqls?|gql|fbs|avsc)$/;

/** True when a changed file is in the part's folder or is shared, or the diff can't say. */
const touches = (
  files: readonly ChangedFile[] | undefined,
  { dir }: PartCheck,
): boolean =>
  !files ||
  dir === "." ||
  files.some((f) =>
    [f.path, f.oldPath ?? ""].some(
      (p) => p.startsWith(`${dir}/`) || SHARED.test(p),
    ),
  );

/** What vitest says, with exit code 0, when no test imports a changed file. */
const NO_TESTS = /No (?:affected )?test files found/i;
const DOC = /\.(?:md|txt)$/i;

/** `argv` without vitest's `--changed [<base>]`: every test. */
const everyTest = (argv: readonly string[]): string[] => {
  const at = argv.indexOf("--changed");
  const value = argv[at + 1]?.startsWith("-") === false ? 1 : 0;
  return argv.filter((_, i) => i < at || i > at + value);
};

/** Tail of a check the repo turned off with an empty command list. */
export const SKIPPED = "skipped (not configured)";

const FAILURE_LINE = /\b(FAIL|✗|×|error|Error|failed|AssertionError)\b/;

/** Keeps failure lines (with one line of context) plus the last `tailLines`. Short output passes whole. */
export function trimOutput(
  text: string,
  tailLines = 25,
  maxChars = 4000,
): string {
  const lines = text.split(/\r?\n/);
  if (lines.length <= tailLines * 2) return text.trim().slice(-maxChars);
  const keep = new Set<number>();
  lines.forEach((l, i) => {
    if (FAILURE_LINE.test(l) && keep.size < 60) {
      keep.add(i);
      if (i + 1 < lines.length) keep.add(i + 1);
    }
  });
  for (let i = lines.length - tailLines; i < lines.length; i++) keep.add(i);
  const picked = [...keep].sort((a, b) => a - b).map((i) => lines[i] ?? "");
  return picked.join("\n").trim().slice(-maxChars);
}

export interface RunChecksOptions {
  cwd: string;
  base: string;
  filesInScope: string[];
  riskPaths: OperatariJson["riskPaths"];
  commands?: Partial<CheckCommands> | undefined;
  /** operatari.json `agentEnv.pass`: test-scoped variables the commands get. */
  envPass?: readonly string[] | undefined;
  platform: string;
  timeoutMs: number;
  /** Repo-relative path of the card; the builder writes evidence there, so it is in scope. */
  cardPath?: string | undefined;
}

/** Runs one command in the card's folder, or in a part's. */
function commandRunner(
  deps: Pick<PipelineDeps, "proc" | "env">,
  o: RunChecksOptions,
) {
  const env = buildAgentEnv(deps.env, { pass: o.envPass });
  return async (argv: readonly string[], dir = ".") => {
    const [bin, ...args] = argv;
    if (!bin)
      return { ok: false, noTests: false, tail: "no command configured" };
    const r = await deps.proc.run({
      bin,
      args,
      cwd: dir === "." ? o.cwd : join(o.cwd, dir),
      env,
      timeoutMs: o.timeoutMs,
    });
    const ok = r.code === 0 && !r.timedOut;
    return {
      ok,
      noTests: NO_TESTS.test(r.stdout + r.stderr),
      tail: ok
        ? ""
        : r.timedOut
          ? "timed out"
          : trimOutput(`${r.stdout}\n${r.stderr}`),
    };
  };
}

/**
 * The runner's own checks: the setup steps, lint, typecheck, affected tests, the checks of
 * each other part of the repo the card changed, e2e, and the diff against scope. A failed setup step fails the checks with its tail, and lint,
 * typecheck, tests and e2e are not run. e2e runs only when configured and only after the
 * other checks passed. Setup steps run before every pass, so they must be safe to repeat.
 */
export async function runChecks(
  deps: Pick<PipelineDeps, "git" | "proc" | "env">,
  o: RunChecksOptions,
): Promise<ChecksReport> {
  const cmds = { ...defaultCommands(o.platform, o.base), ...o.commands };
  const exec = commandRunner(deps, o);
  const base = await diffBase(deps.git, o.cwd, o.base);
  const d = await deps.git.run(
    ["diff", "--name-status", "-M", `${base}...HEAD`],
    o.cwd,
  );
  const files =
    d.code !== 0 || d.timedOut ? undefined : parseNameStatus(d.stdout);
  // A test that reads a file instead of importing it is not in the affected ones, so "none"
  // says nothing about a change to code: then every test runs.
  const check = async (argv: readonly string[]) => {
    const { noTests, ...first } = await exec(argv);
    const isCode = !files || files.some((f) => !DOC.test(f.path));
    if (!first.ok || !noTests || !isCode || !argv.includes("--changed"))
      return first;
    const { ok, tail } = await exec(everyTest(argv));
    return { ok, tail };
  };
  const inPart = async (part: PartCheck) => {
    const { ok, tail } = await exec(part.run, part.dir);
    return { id: part.name, ok, tail };
  };
  const runs: CheckRun[] = [];
  const setup = await runSetup(o.commands, exec);
  if (setup) runs.push(setup);
  if (setup?.ok !== false) {
    for (const id of ["lint", "typecheck", "tests"] as const) {
      if (o.commands?.[id]?.length === 0) {
        runs.push({ id, ok: true, tail: SKIPPED, skipped: true });
        continue;
      }
      runs.push({ id, ...(await check(cmds[id])) });
    }
    for (const part of partsOf(o.commands))
      if (touches(files, part)) runs.push(await inPart(part));
    const e2e = o.commands?.e2e;
    if (e2e?.length === 0)
      runs.push({ id: "e2e", ok: true, tail: SKIPPED, skipped: true });
    else if (e2e && runs.every((r) => r.ok))
      runs.push({ id: "e2e", ...(await check(e2e)) });
  }

  let findings: DiffFinding[] = [];
  if (!files) {
    runs.push({
      id: "scope",
      ok: false,
      tail: `git diff failed: ${d.stderr.trim().slice(0, 200)}`,
    });
  } else {
    const inDiff = detectDiffFindings(
      files,
      o.riskPaths,
      o.filesInScope,
      o.cardPath,
    );
    findings = [
      ...inDiff,
      ...(await skippedTests(deps, { ...o, base }, files, inDiff)),
      ...(await committedSecrets(deps, { ...o, base })),
    ];
    const outside = findings.filter((f) => f.kind === "out-of-scope");
    runs.push({
      id: "scope",
      ok: outside.length === 0,
      tail: outside.map((f) => `${f.path}: ${f.detail}`).join("\n"),
    });
  }
  const stopAndAsk = findings.filter(
    (f) => !GOES_ON.has(f.kind) && !f.forOwner,
  );
  return {
    ok: runs.every((r) => r.ok) && stopAndAsk.length === 0,
    runs,
    stopAndAsk,
    forOwner: findings.filter((f) => f.forOwner),
    olderTests: findings.filter((f) => f.kind === "test-updated"),
    unnamed: findings.filter((f) => f.kind === "unnamed"),
    outOfScope: findings.filter((f) => f.kind === "out-of-scope"),
  };
}

/** Findings that are not a question for the owner; `out-of-scope` fails its own check. */
const GOES_ON: ReadonlySet<DiffFinding["kind"]> = new Set<DiffFinding["kind"]>([
  "out-of-scope",
  "unnamed",
  "test-updated",
]);

/**
 * Secrets any commit of the card adds, also one a later commit takes out again: the
 * branch's history is pushed with it. History that can't be read counts as one.
 */
async function committedSecrets(
  deps: Pick<PipelineDeps, "git">,
  o: RunChecksOptions,
): Promise<DiffFinding[]> {
  const p = await deps.git.run(
    ["log", "-p", "-U0", "--no-color", `${o.base}..HEAD`],
    o.cwd,
  );
  if (p.code === 0 && !p.timedOut) return detectSecrets(p.stdout);
  return [
    {
      kind: "secret",
      path: ".",
      detail: "could not read the card's commits to check them for secrets",
    },
  ];
}

/**
 * Skipped tests in the changed test files, and cases taken out of an older test the card
 * doesn't name; a diff that can't be read counts as a skip.
 */
async function skippedTests(
  deps: Pick<PipelineDeps, "git">,
  o: RunChecksOptions,
  files: ChangedFile[],
  inDiff: DiffFinding[],
): Promise<DiffFinding[]> {
  const older = new Set(
    inDiff.filter((f) => f.kind === "test-updated").map((f) => f.path),
  );
  const tests = files
    .filter(
      (f) => f.status !== "D" && (isTestFile(f.path) || older.has(f.path)),
    )
    .map((f) => f.path);
  if (tests.length === 0) return [];
  const p = await deps.git.run(
    ["diff", "-U0", `${o.base}...HEAD`, "--", ...tests],
    o.cwd,
  );
  if (p.code === 0 && !p.timedOut)
    return [
      ...detectSkippedTests(p.stdout),
      ...detectRemovedTests(p.stdout).filter((f) => older.has(f.path)),
    ];
  return tests.map((path) => ({
    kind: "test-skipped",
    path,
    detail: "could not read the test diff to check for skipped tests",
  }));
}

/** Runs commands in order in `cwd`, stopping at the first that fails. */
export async function runSteps(
  deps: Pick<PipelineDeps, "proc" | "env">,
  o: Pick<RunChecksOptions, "cwd" | "envPass" | "timeoutMs">,
  steps: readonly (readonly string[])[],
): Promise<{ ok: boolean; timedOut: boolean; tail: string }> {
  const env = buildAgentEnv(deps.env, { pass: o.envPass });
  for (const [bin, ...args] of steps) {
    if (!bin) continue;
    const { cwd, timeoutMs } = o;
    const r = await deps.proc.run({ bin, args, cwd, env, timeoutMs });
    if (r.code === 0 && !r.timedOut) continue;
    const said = trimOutput(`${r.stdout}\n${r.stderr}`);
    const late = `stopped after ${Math.round(timeoutMs / 60_000)} minutes`;
    return {
      ok: false,
      timedOut: r.timedOut,
      tail: `${[bin, ...args].join(" ")}\n${r.timedOut ? `${late}\n` : ""}${said}`,
    };
  }
  return { ok: true, timedOut: false, tail: "" };
}

/** The setup steps in order, stopping at the first failure; undefined when none are set. */
async function runSetup(
  commands: Partial<CheckCommands> | undefined,
  exec: (argv: readonly string[]) => Promise<{ ok: boolean; tail: string }>,
): Promise<CheckRun | undefined> {
  const steps: unknown = commands?.setup;
  if (steps === undefined || (Array.isArray(steps) && steps.length === 0))
    return undefined;
  if (
    !Array.isArray(steps) ||
    !steps.every(
      (s) => Array.isArray(s) && s.every((a) => typeof a === "string"),
    )
  )
    return {
      id: "setup",
      ok: false,
      tail: 'commands.setup must be a list of argv lists, such as [["docker", "compose", "up", "-d"]]',
    };
  for (const [i, argv] of (steps as string[][]).entries()) {
    const r = await exec(argv);
    if (!r.ok)
      return {
        id: "setup",
        ok: false,
        tail: `step ${i + 1} of ${steps.length} failed: ${argv.join(" ")}\n${r.tail}`,
      };
  }
  return { id: "setup", ok: true, tail: "" };
}

/** Checks skipped on purpose, for the report. */
export function skippedChecks(report: ChecksReport): string[] {
  return report.runs.filter((r) => r.skipped).map((r) => r.id);
}

export function failureTail(report: ChecksReport): string {
  return report.runs
    .filter((r) => !r.ok)
    .map((r) => `## ${r.id}\n${r.tail}`)
    .join("\n\n");
}
