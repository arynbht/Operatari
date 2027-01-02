import picomatch from "picomatch";

import type { OperatariJson } from "../preflight/types.js";
import { steersAgents } from "../preflight/steers.js";
import { secretIn } from "./floor.js";
import type { DiffFinding } from "./types.js";

export interface ChangedFile {
  /** A added, M modified, D deleted, R renamed (path is the new one; oldPath the old). */
  status: "A" | "M" | "D" | "R";
  path: string;
  oldPath?: string;
}

/** Parses `git diff --name-status` (tab separated). */
export function parseNameStatus(out: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [code = "", a = "", b] = line.split("\t");
    const s = code[0];
    if (s === "R" && b) files.push({ status: "R", oldPath: a, path: b });
    else if (s === "A" || s === "M" || s === "D")
      files.push({ status: s, path: a });
    else if (s === "C" && b) files.push({ status: "A", path: b });
    else if (a) files.push({ status: "M", path: a });
  }
  return files;
}

const TEST_FILE =
  /(^|\/)(__tests__\/|[^/]+\.(test|spec)\.[cm]?[jt]sx?$|test_[^/]*\.py$|[^/]+_test\.(py|go)$)/;
const norm = (p: string) => p.split("\\").join("/");

export const isTestFile = (path: string): boolean => TEST_FILE.test(norm(path));

/** Browser checks, snapshots and recorded outputs: tests by where they are or what they hold. */
const TEST_PART =
  /(^|\/)(e2e|tests?|__snapshots__)\/|\.snap$|(^|\/)golden[^/]*\.json$/;

/** A test, or what a test compares with. */
const isTestPart = (path: string): boolean =>
  isTestFile(path) || TEST_PART.test(norm(path));

/** A test case opening, in JS or TS, then Python, then Go. */
const TEST_CASE =
  /^\s*(?:(?:it|test)(?:\.\w+)*\s*[(`]|(?:async\s+)?def\s+test_|func\s+Test)/;

/** Files whose patch takes out more test cases than it puts in. */
export function detectRemovedTests(patch: string): DiffFinding[] {
  const net = new Map<string, number>();
  let file: string | undefined;
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (file && /^[+-]/.test(line) && TEST_CASE.test(line.slice(1)))
      net.set(file, (net.get(file) ?? 0) + (line[0] === "+" ? 1 : -1));
  }
  return [...net]
    .filter(([, n]) => n < 0)
    .map(([path, n]) => ({
      kind: "test-deleted",
      path,
      detail: `${-n} test case(s) taken out of an older test`,
    }));
}

/** A skip in JS or TS, then Python (pytest, unittest), then Go. */
const SKIP =
  /\b(?:x(?:it|test|describe)|(?:it|test|describe)\.skip(?:If)?)\s*\(|\bpytest\.(?:mark\.(?:skip|xfail)|skip\()|@(?:unittest\.)?skip(?:If|Unless)?\b|\b[tb]\.Skip(?:f|Now)?\(/;

/**
 * Test files whose added lines skip a test (`it.skip(`, `xit(`, `describe.skipIf(`...),
 * read from `git diff -U0` of the changed test files.
 */
export function detectSkippedTests(patch: string): DiffFinding[] {
  const found: DiffFinding[] = [];
  let file: string | undefined;
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (
      file &&
      line.startsWith("+") &&
      SKIP.test(line) &&
      !found.some((f) => f.path === file)
    )
      found.push({
        kind: "test-skipped",
        path: file,
        detail: "a test is skipped",
      });
  }
  return found;
}

/** Files whose added lines hold a secret, read from a `-p` patch. Never quotes the secret. */
export function detectSecrets(patch: string): DiffFinding[] {
  const found: DiffFinding[] = [];
  let file = ".";
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (line.startsWith("+")) {
      const what = secretIn(line.slice(1));
      if (what && !found.some((f) => f.path === file))
        found.push({
          kind: "secret",
          path: file,
          detail: `${what} was committed: replace it where it was made, then start the card again, since the branch's history keeps it`,
        });
    }
  }
  return found;
}

/** A scope entry is an exact file, a folder or a glob. */
export function inScope(path: string, scope: string[]): boolean {
  const p = norm(path);
  return scope.some((raw) => {
    const s = norm(raw).replace(/^\.\//, "");
    if (/[*?{[]/.test(s)) return picomatch(s, { dot: true })(p);
    return p === s || p.startsWith(s.endsWith("/") ? s : `${s}/`);
  });
}

/**
 * Evidence and screenshot folders: a builder saves proof of its criteria there, so they
 * are in every card's scope (trial F16). Risk-path and test detectors still apply.
 */
export const EVIDENCE_SCOPE = [
  "**/evidence/**",
  "**/screenshots/**",
  "**/ui-shots/**",
  "**/shots/**",
];

/** Where the cards are: what one asks for is never another card's to change. */
const CARDS = "cards/";

/** The runner adds a card's parked notes here on delivery, which may be tried twice. */
const RUNNER_WRITES = ["BACKLOG.md"];

const GROUP_KIND: Record<string, DiffFinding["kind"]> = {
  dependencies: "dependency",
  migrations: "migration",
  ciAgentConfig: "ci-agent-config",
};

type Matchers = ReadonlyArray<readonly [string, (p: string) => boolean]>;

/**
 * One finding per risk group the path matches. It is `forOwner` when the card names the
 * file, since the owner approved it with the card; a wide folder in scope names no risky
 * file, except for migrations. What steers the agents always stops.
 */
function riskFindings(
  path: string,
  matchers: Matchers,
  filesInScope: string[],
): DiffFinding[] {
  return matchers
    .filter(([, match]) => match(norm(path)))
    .map(([group, match]) => {
      const kind = GROUP_KIND[group] ?? "risk-path";
      const planned =
        !steersAgents(path) &&
        filesInScope.some(
          (s) =>
            inScope(path, [s]) &&
            (kind === "migration" || match(norm(s).replace(/^\.\//, ""))),
        );
      return {
        kind,
        path,
        detail: planned
          ? `the card names it (risk group "${group}")`
          : `matches risk group "${group}"`,
        ...(planned ? { forOwner: true as const } : {}),
      };
    });
}

/** The PR body's lines for findings the card planned (empty when there are none). */
export const forOwnerLines = (found: DiffFinding[]): string[] =>
  found.length === 0
    ? []
    : [
        "",
        "For you to check before merging (the card names them, so the runner did not stop):",
        ...found.map((f) => `- ${f.kind}: ${f.path}`),
      ];

/** What a file the card doesn't name comes to. */
function outsideFinding({ status, path }: ChangedFile): DiffFinding {
  if (norm(path).startsWith(CARDS))
    return { kind: "out-of-scope", path, detail: "another card's file" };
  return status === "M" && isTestPart(path)
    ? {
        kind: "test-updated",
        path,
        detail: "an older test, updated for this card's change",
      }
    : { kind: "unnamed", path, detail: "not in the card's Files in scope" };
}

/**
 * Detectors for the stop-and-ask diffs (CLAUDE.md rule 4) plus the scope check.
 * A path is reported once per matching risk group, so a file in two groups shows twice.
 * A changed test is no finding (rule 4: the commit names it); a deleted one is, and
 * `detectSkippedTests` finds a skipped one. A risky file the card names is `forOwner`.
 * Outside the scope, an older test is `test-updated` (DECISIONS.md D-29), another card's
 * file is `out-of-scope`, and any other file is `unnamed`, which stops nothing (D-40).
 */
export function detectDiffFindings(
  files: ChangedFile[],
  riskPaths: OperatariJson["riskPaths"],
  filesInScope: string[],
  cardPath?: string,
): DiffFinding[] {
  const found: DiffFinding[] = [];
  const card =
    cardPath === undefined ? undefined : norm(cardPath).replace(/^\.\//, "");
  const matchers = Object.entries(riskPaths).map(
    ([group, globs]) => [group, picomatch(globs, { dot: true })] as const,
  );
  for (const f of files) {
    const paths = f.oldPath ? [f.path, f.oldPath] : [f.path];
    for (const path of paths)
      found.push(...riskFindings(path, matchers, filesInScope));
    const gone =
      (f.status === "D" && isTestFile(f.path)) ||
      (f.status === "R" && isTestFile(f.oldPath ?? "") && !isTestFile(f.path));
    if (gone)
      found.push({
        kind: "test-deleted",
        path: f.oldPath ?? f.path,
        detail: "existing test deleted",
      });
    if (
      norm(f.path) !== card &&
      !inScope(f.path, filesInScope) &&
      !inScope(f.path, [...EVIDENCE_SCOPE, ...RUNNER_WRITES])
    )
      found.push(outsideFinding(f));
  }
  return found;
}
