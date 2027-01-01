import { describe, expect, it } from "vitest";

import { runChecks } from "./checks.js";
import {
  claudeJson,
  fakeGit,
  fakePipelineDeps,
  fakeProc,
  type GitRule,
  ok,
} from "./fakes.js";
import { runCard } from "./run-card.js";

// D-29: a card may update an older test that its own change breaks. It never deletes one,
// skips one or takes cases out of one, and the owner is told of each.

const check = (names: string, patch = "", riskPaths = {}) => {
  const { git } = fakeGit([
    [(a) => a[0] === "diff" && a.includes("--name-status"), ok(names)],
    [(a) => a[0] === "diff" && a.includes("-U0"), ok(patch)],
    [(a) => a[0] === "rev-list", ok("0\t0\n")],
  ]);
  return runChecks(
    { git, proc: fakeProc(() => ({})).proc, env: {} },
    {
      cwd: "/w",
      base: "develop",
      filesInScope: ["src/a.ts"],
      riskPaths,
      platform: "linux",
      timeoutMs: 1000,
    },
  );
};
const patchOf = (file: string, ...lines: string[]) =>
  [`+++ b/${file}`, ...lines].join("\n");

describe("an older test outside the card's files", () => {
  it.each([
    "src/b.test.ts",
    "e2e/areas/journey.mjs",
    "src/__snapshots__/b.ts.snap",
    "src/golden.json",
  ])("may be updated, and is listed: %s", async (file) => {
    const r = await check(`M\tsrc/a.ts\nM\t${file}`);
    expect(r).toMatchObject({ ok: true, outOfScope: [], stopAndAsk: [] });
    expect(r.olderTests.map((f) => f.path)).toEqual([file]);
  });

  it("still stops the card when it is deleted, or a case is taken out or skipped", async () => {
    const file = "src/b.test.ts";
    const kinds = async (names: string, patch = "") =>
      (await check(names, patch)).stopAndAsk.map((f) => f.kind);
    expect(await kinds(`D\t${file}`)).toEqual(["test-deleted"]);
    expect(
      await kinds(`M\t${file}`, patchOf(file, '-  it("adds", () => {')),
    ).toEqual(["test-deleted"]);
    expect(
      await kinds(
        `M\t${file}`,
        patchOf(file, '-  it("adds", () => {', '+  it.skip("adds", () => {'),
      ),
    ).toEqual(["test-skipped"]);
    expect(
      await kinds(
        `M\t${file}`,
        patchOf(file, '-  it("adds", () => {', '+  it("adds two", () => {'),
      ),
    ).toEqual([]);
  });

  it("is told apart from other files, and opens no door to a risk path", async () => {
    for (const line of ["M\tsrc/b.ts", "A\tsrc/c.test.ts", "D\te2e/x.mjs"]) {
      const r = await check(line);
      expect(r.olderTests, line).toEqual([]);
      expect(r.unnamed, line).toHaveLength(1);
    }
    const risky = await check("M\te2e/auth.mjs", "", { auth: ["**/auth*"] });
    expect(risky.stopAndAsk.map((f) => f.kind)).toEqual(["risk-path"]);
  });
});

describe("what the owner decided for the whole run", () => {
  it("reaches builder and reviewer, and an updated test is in the card's notes", async () => {
    const rules: GitRule[] = [
      [
        (a) => a[0] === "diff" && a.includes("--name-status"),
        ok("M\tsrc/a.ts\nM\tsrc/b.test.ts"),
      ],
      [(a) => a[1] === "--abbrev-ref", ok("develop\n")],
      [(a) => a[0] === "rev-parse", ok("sha1\n")],
    ];
    const { proc, specs } = fakeProc((s) => {
      if (s.bin !== "claude") return {};
      const review = s.input?.includes("Commit to review");
      const verdict = JSON.stringify({ approved: true, findings: [] });
      return { stdout: claudeJson({ result: review ? verdict : "built" }) };
    });
    const r = await runCard(fakePipelineDeps(fakeGit(rules).git, proc), {
      repoPath: "/r/app",
      cardId: "c1",
      cardPath: "cards/c1.md",
      filesInScope: ["src/a.ts"],
      gate: "low",
      platform: "linux",
      config: { riskPaths: {} },
      decisions: ["Keep the old\nnames"],
    });
    expect(r.outcome.kind).toBe("merged");
    expect(r.notes).toEqual([
      "Updated an older test this card doesn't name: src/b.test.ts",
    ]);
    const briefs = specs.filter((s) => s.bin === "claude").map((s) => s.input);
    expect(briefs).toHaveLength(2);
    for (const b of briefs)
      expect(b).toContain(JSON.stringify({ decision: "Keep the old\nnames" }));
  });
});
