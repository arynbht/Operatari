import type { RunSummary } from "@arynbht/operatari-runner";
import { expect, it } from "vitest";

import { bugLines, summaryText } from "./run-summary.js";

const summary = (ok: boolean): RunSummary => {
  const usage = { cards: 0, reviewableLines: 0 };
  return {
    stopReason: "complete",
    usage,
    costUsd: 1,
    cards: [],
    state: {
      v: 1,
      runId: "r",
      startedAt: 0,
      status: "complete",
      usage,
      cards: [],
      fullCheck: {
        unchecked: [],
        suspects: ["T-1"],
        last: { ok, sha: "abc", minutes: 1, tail: "" },
      },
    },
  };
};

it("says at the end that the merged code is broken, which every card merging hides", () => {
  expect(summaryText(summary(false), false)).toContain(
    "THE MERGED CODE FAILS ITS FULL CHECK",
  );
  expect(summaryText(summary(true), false)).not.toContain("FULL CHECK");
});

it("shows the newest twenty of a long list, and how many more there are", () => {
  const list = Array.from(
    { length: 25 },
    (_, i) => `- [T-1, builder, 2026-12-27] bug ${i}\n  Decision:\n`,
  ).join("");
  const text = bugLines(list);
  expect(text).toContain("for you to decide (25)");
  expect(text).toContain("(5 earlier ones are in the file)");
  expect(text).not.toContain("bug 4\n");
  expect(text).toContain("bug 24");
  expect(bugLines(undefined)).toBe("");
});
