import { describe, expect, it } from "vitest";

import { fakeProc } from "../pipeline/fakes.js";
import type { ProcessResult } from "../pipeline/types.js";
import { worktreePath } from "../pipeline/worktree.js";
import { ends, laneCard, laneInput, laneWorld, MIN } from "./lane-fakes.js";
import { runLoop } from "./run-loop.js";
import type { LoopInput } from "./types.js";

// The repo's full check on the merged code: every few merges, and once at the end.

const PLACE = worktreePath("/r/app", "full-check");
const ids = (n: number) =>
  Array.from({ length: n }, (_, i) => laneCard(`c${i + 1}`));

/** A run of cards one after another; `check` says how each full check ends. */
async function run(
  cards: number,
  check: (nth: number) => Partial<ProcessResult>,
  config: Partial<LoopInput["config"]> = {},
) {
  const w = laneWorld();
  let nth = 0;
  const p = fakeProc((spec) => (spec.bin === "e2e" ? check(++nth) : {}));
  const { proc } = p;
  w.deps.pipeline.proc = {
    async run(spec) {
      if (spec.bin === "e2e") await w.clock.sleep(3 * MIN);
      return proc.run(spec);
    },
  };
  const sum = await w.clock.run(
    runLoop(
      w.deps,
      laneInput(ids(cards), {
        lanes: 1,
        config: {
          riskPaths: {},
          commands: { full: ["e2e", "--all"] },
          ...config,
        },
      }),
    ),
  );
  const told = w.events.filter((e) => e.type === "full-check");
  const report = w.files.get("/r/app/.rachetari/run-report.md") ?? "";
  return { ...w, sum, told, report, checks: () => nth, specs: p.specs };
}

const passes = () => ({});
const fails = () => ({ code: 1, stdout: "FAIL timer: cannot read 'top'" });

describe("the full check on the merged code", () => {
  it("runs after every five merges and once more for the rest", async () => {
    const r = await run(7, passes);
    expect(r.checks()).toBe(2);
    expect(r.told.map((e) => [e.result, e.cards.join(" ")])).toEqual([
      ["started", "c1 c2 c3 c4 c5"],
      ["passed", "c1 c2 c3 c4 c5"],
      ["started", "c6 c7"],
      ["passed", "c6 c7"],
    ]);
    expect(r.report).toContain("Full check on the merged code: passed");
  });

  it("runs in its own worktree of the merged branch, and removes it", async () => {
    const r = await run(1, passes);
    expect(r.specs.find((s) => s.bin === "e2e")).toMatchObject({
      args: ["--all"],
      cwd: PLACE,
    });
    const git = r.calls.map((c) => c.args.join(" "));
    expect(git).toContain(`worktree add --detach ${PLACE} tip`);
    expect(git.lastIndexOf(`worktree remove --force ${PLACE}`)).toBeGreaterThan(
      git.indexOf(`worktree add --detach ${PLACE} tip`),
    );
  });

  it("says at once what broke and what merged since it last passed, and goes on", async () => {
    const r = await run(6, (nth) => (nth === 1 ? passes() : fails()), {
      fullCheckEvery: 2,
    });
    expect(ends(r.sum)).toEqual(Array(6).fill("merged"));
    const failed = r.told.filter((e) => e.result === "failed");
    expect(failed[0]).toMatchObject({ cards: ["c3", "c4"], passed: "tip" });
    expect(failed[0]?.detail).toContain("FAIL timer");
    expect(failed[1]?.cards).toEqual(["c3", "c4", "c5", "c6"]);
    const said = r.events.indexOf(failed[0]!);
    const lastCard = r.events.findIndex(
      (e) => e.type === "card-started" && e.cardId === "c6",
    );
    expect(said).toBeLessThan(lastCard);
    expect(r.report).toContain("Full check on the merged code: FAILED");
    expect(r.report).toContain("Merged since: c3, c4, c5, c6");
  });

  it("does not blame the cards when it never passed in this run", async () => {
    const r = await run(1, fails);
    expect(r.report).toContain("it may have failed before it");
  });

  it("counts a failure only when it fails twice", async () => {
    const r = await run(1, (nth) => (nth === 1 ? fails() : passes()));
    expect(r.checks()).toBe(2);
    expect(r.told.at(-1)?.result).toBe("passed");
  });

  it("does not try again after running out of time", async () => {
    const r = await run(1, () => ({ code: 1, timedOut: true }));
    expect(r.checks()).toBe(1);
    expect(r.told.at(-1)?.detail).toContain("stopped after 20 minutes");
  });

  it("runs nothing when the repo has none", async () => {
    const r = await run(6, passes, { commands: {} });
    expect(r.checks()).toBe(0);
    expect(r.told).toEqual([]);
    expect(r.sum.state.fullCheck).toBeUndefined();
  });
});
