import { describe, expect, it } from "vitest";

import { fakeProc } from "./fakes.js";
import { createGhPrOpener, GH_TIMEOUT_MS } from "./pr.js";

const args = {
  cwd: "/wt",
  branch: "card/c1",
  base: "develop",
  title: "card c1",
  body: "b",
};
const URL1 = "https://github.com/o/r/pull/9";

describe("createGhPrOpener", () => {
  it("creates a ready (not draft) PR into develop with a 60 s timeout and no prompts", async () => {
    const { proc, specs } = fakeProc(() => ({
      stdout: `${URL1}\n`,
    }));
    const r = await createGhPrOpener(proc, { PATH: "p", X: undefined }).open(
      args,
    );
    expect(r).toEqual({ ok: true, url: URL1 });
    const s = specs[0]!;
    expect(s.bin).toBe("gh");
    expect(s.args.slice(0, 3)).toEqual([
      "api",
      "repos/{owner}/{repo}/pulls",
      "--method=POST",
    ]);
    expect(s.args.join(" ")).not.toContain("draft");
    expect(s.args).toContain("base=develop");
    expect(s.args).toContain("head=card/c1");
    expect(s.timeoutMs).toBe(GH_TIMEOUT_MS);
    expect(s.timeoutMs).toBe(60_000);
    expect(s.env).toEqual({ PATH: "p", GIT_TERMINAL_PROMPT: "0" });
  });
  it("only ever runs create", async () => {
    const { proc, specs } = fakeProc(() => ({ stdout: URL1 }));
    await createGhPrOpener(proc, {}).open(args);
    for (const s of specs) {
      expect(s.args[1]).toBe("repos/{owner}/{repo}/pulls");
      expect(s.args.join(" ")).not.toMatch(/merge|ready|graphql/);
    }
  });
  it.each(["main", "staging"])(
    "opens a PR into %s (a PR is how a card reaches a branch the runner never merges into)",
    async (base) => {
      const { proc, specs } = fakeProc(() => ({
        stdout: "https://github.com/o/r/pull/7\n",
      }));
      const r = await createGhPrOpener(proc, {}).open({ ...args, base });
      expect(r.ok).toBe(true);
      expect(specs[0]?.args).toContain(`base=${base}`);
    },
  );
  it("reports a timeout, a failure and a missing url", async () => {
    const t = fakeProc(() => ({ code: 1, timedOut: true }));
    const rt = await createGhPrOpener(t.proc, {}).open(args);
    expect(!rt.ok && rt.error).toContain("timed out");
    const f = fakeProc(() => ({ code: 1, stderr: "no auth" }));
    const rf = await createGhPrOpener(f.proc, {}).open(args);
    expect(!rf.ok && rf.error).toContain("no auth");
    const n = fakeProc(() => ({ stdout: "done" }));
    expect((await createGhPrOpener(n.proc, {}).open(args)).ok).toBe(false);
  });
});
