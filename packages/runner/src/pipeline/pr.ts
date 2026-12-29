import type { PrOpener, ProcessRunner } from "./types.js";

/** `gh` is killed after this long. */
export const GH_TIMEOUT_MS = 60_000;

/**
 * The real PR opener, through GitHub's plain API with `gh api`, which fills in the repo from
 * the folder's remote. `gh pr create` uses GitHub's other API, GraphQL, which a cloud
 * session refuses.
 * The PR is opened READY for review: CI runs only on ready PRs, and the runner can never
 * mark one ready. It only ever creates; it never merges a PR or marks one ready. Any base
 * is accepted, main and staging included: a PR is how a card reaches a branch the runner
 * never merges into (a hotfix into main, say). `GIT_TERMINAL_PROMPT=0` and
 * the timeout keep it from waiting for a person.
 */
export function createGhPrOpener(
  proc: ProcessRunner,
  env: Readonly<Record<string, string | undefined>>,
): PrOpener {
  return {
    async open({ cwd, branch, base, title, body }) {
      const childEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(env))
        if (v !== undefined) childEnv[k] = v;
      childEnv.GIT_TERMINAL_PROMPT = "0";
      const r = await proc.run({
        bin: "gh",
        args: [
          "api",
          "repos/{owner}/{repo}/pulls",
          "--method=POST",
          "--jq=.html_url",
          ...Object.entries({ base, head: branch, title, body }).flatMap(
            ([name, value]) => ["--raw-field", `${name}=${value}`],
          ),
        ],
        cwd,
        env: childEnv,
        timeoutMs: GH_TIMEOUT_MS,
      });
      if (r.timedOut)
        return {
          ok: false,
          error: "opening the pull request timed out after 60 s",
        };
      if (r.code !== 0)
        return {
          ok: false,
          error: `opening the pull request failed: ${[r.stderr, r.stdout]
            .map((t) => t.trim())
            .filter(Boolean)
            .join(" ")
            .slice(0, 300)}`,
        };
      const url = r.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^https?:\/\//.test(l))
        .pop();
      return url
        ? { ok: true, url }
        : { ok: false, error: "GitHub gave no address for the pull request" };
    },
  };
}
