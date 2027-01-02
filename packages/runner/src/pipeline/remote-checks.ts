import type { GitRunner } from "../preflight/types.js";
import type { ProcessRunner } from "./types.js";

/** What GitHub's checks last said about a branch. */
export interface RemoteChecks {
  /** The names of the ones that failed; empty when none did. */
  failing: string[];
  /** Where the first of them can be read. */
  url?: string;
}

/** Undefined when GitHub can't say: no remote, no `gh`, no sign-in, or no checks at all. */
export type ReadRemoteChecks = (
  repoPath: string,
  branch: string,
) => Promise<RemoteChecks | undefined>;

const TIMEOUT_MS = 20_000;
const FAILED = new Set(["failure", "timed_out", "startup_failure"]);
/** Ended without saying whether the code is good; the run before it still counts. */
const SAYS_NOTHING = new Set(["cancelled", "skipped", "stale", "neutral"]);

interface Result {
  name: string;
  failed: boolean;
  url?: string;
}

interface ActionsRuns {
  workflow_runs?: Array<{
    workflow_id: number;
    name?: string;
    path?: string;
    status: string;
    conclusion: string | null;
    html_url?: string;
  }>;
}

/**
 * Each workflow's newest finished run, out of runs listed newest first. A run that was
 * cancelled, as a push soon after another does, says nothing, so the one before it counts.
 * A workflow whose file is gone from the branch no longer counts.
 */
function workflowResults(
  { workflow_runs: runs = [] }: ActionsRuns,
  files: ReadonlySet<string>,
): Result[] {
  const seen = new Map<number, Result>();
  for (const r of runs) {
    if (r.status !== "completed" || seen.has(r.workflow_id)) continue;
    if (!r.conclusion || SAYS_NOTHING.has(r.conclusion)) continue;
    if (!files.has((r.path ?? "").split("@")[0] ?? "")) continue;
    seen.set(r.workflow_id, {
      name: r.name ?? r.path ?? "a workflow",
      failed: FAILED.has(r.conclusion),
      ...(r.html_url ? { url: r.html_url } : {}),
    });
  }
  return [...seen.values()];
}

interface CheckRuns {
  check_runs?: Array<{
    name: string;
    conclusion: string | null;
    html_url?: string | null;
    app?: { slug?: string } | null;
  }>;
}

/** Checks of other services on the branch's newest commit; GitHub's own are runs above. */
const otherChecks = ({ check_runs: runs = [] }: CheckRuns): Result[] =>
  runs
    .filter((r) => r.app?.slug !== "github-actions" && r.conclusion)
    .map((r) => ({
      name: r.name,
      failed: FAILED.has(r.conclusion ?? ""),
      ...(r.html_url ? { url: r.html_url } : {}),
    }));

interface Statuses {
  statuses?: Array<{
    context: string;
    state: string;
    target_url?: string | null;
  }>;
}

/** What older services report, such as a hosted build. */
const statusResults = ({ statuses = [] }: Statuses): Result[] =>
  statuses
    .filter((s) => s.state !== "pending")
    .map((s) => ({
      name: s.context,
      failed: s.state === "failure" || s.state === "error",
      ...(s.target_url ? { url: s.target_url } : {}),
    }));

/** Reads GitHub's checks with `gh api`, as the pull requests are (see `createGhPrOpener`). */
export function createGhChecks(
  proc: ProcessRunner,
  git: GitRunner,
  env: Readonly<Record<string, string | undefined>>,
): ReadRemoteChecks {
  const childEnv = Object.fromEntries(
    Object.entries({ ...env, GIT_TERMINAL_PROMPT: "0" }).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
  return async (repoPath, branch) => {
    const ask = async <T>(path: string): Promise<T | undefined> => {
      try {
        const r = await proc.run({
          bin: "gh",
          args: ["api", `repos/{owner}/{repo}/${path}`],
          cwd: repoPath,
          env: childEnv,
          timeoutMs: TIMEOUT_MS,
        });
        return r.code === 0 && !r.timedOut
          ? (JSON.parse(r.stdout) as T)
          : undefined;
      } catch {
        return undefined;
      }
    };
    const on = encodeURIComponent(branch);
    const [runs, checks, statuses, tree] = await Promise.all([
      ask<ActionsRuns>(`actions/runs?branch=${on}&event=push&per_page=100`),
      ask<CheckRuns>(`commits/${on}/check-runs?per_page=100`),
      ask<Statuses>(`commits/${on}/status`),
      git.run(
        ["ls-tree", "--name-only", branch, ".github/workflows/"],
        repoPath,
      ),
    ]);
    const files = new Set(tree.stdout.split(/\r?\n/).filter(Boolean));
    const results = [
      ...workflowResults(runs ?? {}, files),
      ...otherChecks(checks ?? {}),
      ...statusResults(statuses ?? {}),
    ];
    if (results.length === 0) return undefined;
    const failed = results.filter((r) => r.failed);
    const url = failed.find((r) => r.url)?.url;
    return {
      failing: [...new Set(failed.map((r) => r.name))],
      ...(url ? { url } : {}),
    };
  };
}

/** The failing checks in one line for the owner; undefined when none fail. */
export const failingLine = (
  branch: string,
  { failing, url }: RemoteChecks,
): string | undefined =>
  failing.length === 0
    ? undefined
    : `GitHub's checks fail on ${branch}: ${failing.join(", ")}${url ? ` (${url})` : ""}`;
