import { describe, expect, it } from "vitest";

import { fakeGit, fakeProc } from "./fakes.js";
import { createGhChecks, failingLine } from "./remote-checks.js";

// What GitHub's checks say about the branch a run merges into, in GitHub's own shapes.

const run = (over: Record<string, unknown>) => ({
  workflow_id: 1,
  name: "CI",
  path: ".github/workflows/ci.yml",
  status: "completed",
  conclusion: "success",
  html_url: "https://github.test/runs/1",
  ...over,
});

function ask(
  o: {
    runs?: unknown[];
    checks?: unknown[];
    statuses?: unknown[];
    files?: string;
    code?: number;
  } = {},
) {
  const { proc, specs } = fakeProc((s) => {
    const path = s.args[1] ?? "";
    const body = path.includes("actions/runs")
      ? { workflow_runs: o.runs ?? [] }
      : path.includes("check-runs")
        ? { check_runs: o.checks ?? [] }
        : { statuses: o.statuses ?? [] };
    return { code: o.code ?? 0, stdout: JSON.stringify(body) };
  });
  const { git } = fakeGit([
    [
      (a) => a[0] === "ls-tree",
      { stdout: o.files ?? ".github/workflows/ci.yml\n" },
    ],
  ]);
  const read = createGhChecks(proc, git, { PATH: "p" });
  return { specs, answer: read("/r/app", "feature/a b") };
}

describe("reading GitHub's checks", () => {
  it("names a failing workflow and where to read it", async () => {
    const { answer, specs } = ask({ runs: [run({ conclusion: "failure" })] });
    const said = await answer;
    expect(said).toEqual({
      failing: ["CI"],
      url: "https://github.test/runs/1",
    });
    expect(failingLine("develop", said!)).toBe(
      "GitHub's checks fail on develop: CI (https://github.test/runs/1)",
    );
    expect(specs.every((s) => s.bin === "gh" && s.cwd === "/r/app")).toBe(true);
    expect(specs[0]?.args[1]).toContain("branch=feature%2Fa%20b");
  });

  it("goes by each workflow's newest run that says something", async () => {
    const failing = run({ conclusion: "failure" });
    const fixed = await ask({ runs: [run({}), failing] }).answer;
    expect(fixed?.failing).toEqual([]);
    for (const newer of [
      run({ status: "in_progress", conclusion: null }),
      run({ conclusion: "cancelled" }),
      run({ conclusion: "skipped" }),
    ])
      expect((await ask({ runs: [newer, failing] }).answer)?.failing).toEqual([
        "CI",
      ]);
  });

  it("forgets a workflow whose file is gone", async () => {
    const gone = run({
      workflow_id: 2,
      name: "Old",
      path: ".github/workflows/old.yml",
      conclusion: "failure",
    });
    expect((await ask({ runs: [run({}), gone] }).answer)?.failing).toEqual([]);
  });

  it("hears other services, in both ways they can report", async () => {
    const said = await ask({
      checks: [
        {
          name: "build",
          conclusion: "failure",
          app: { slug: "github-actions" },
        },
        { name: "scan", conclusion: "timed_out", app: { slug: "scanner" } },
        { name: "slow", conclusion: null, app: { slug: "scanner" } },
      ],
      statuses: [
        {
          context: "hosted build",
          state: "error",
          target_url: "https://h.test",
        },
        { context: "later", state: "pending" },
      ],
    }).answer;
    expect(said).toEqual({
      failing: ["scan", "hosted build"],
      url: "https://h.test",
    });
  });

  it("says nothing when there are no checks or GitHub can't be asked", async () => {
    expect(await ask().answer).toBeUndefined();
    expect(
      await ask({ code: 1, runs: [run({ conclusion: "failure" })] }).answer,
    ).toBeUndefined();
  });
});
