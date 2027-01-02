import { describe, expect, it } from "vitest";

import type { RemoteChecks } from "../pipeline/remote-checks.js";
import { laneCard, laneInput, laneWorld, MIN } from "./lane-fakes.js";
import { runLoop } from "./run-loop.js";
import type { LoopInput } from "./types.js";

// A run stops, and says so, when GitHub's checks fail on the branch it merges into.

const FAILING: RemoteChecks = { failing: ["CI"], url: "https://x.test/1" };
const LINE = "GitHub's checks fail on develop: CI (https://x.test/1)";

function world(failsFrom: number) {
  const w = laneWorld();
  let asked = 0;
  w.deps.readChecks = () => {
    asked += 1;
    return Promise.resolve(
      w.clock.now() >= failsFrom * MIN ? FAILING : { failing: [] },
    );
  };
  const run = (over: Partial<LoopInput> = {}) =>
    w.clock.run(
      runLoop(
        w.deps,
        laneInput(
          ["a", "b", "c"].map((id) => laneCard(id)),
          { lanes: 1, ...over },
        ),
      ),
    );
  return { ...w, run, asked: () => asked };
}

describe("failing GitHub checks", () => {
  it("start no more cards, and the owner hears which check and where", async () => {
    const w = world(5);
    const sum = await w.run();
    expect(w.order()).toEqual(["a"]);
    expect(sum.stopReason).toBe("github-failing");
    expect(sum.state.stopDetail).toBe(LINE);
    expect(w.events.at(-1)).toEqual({
      type: "run-stopped",
      reason: "github-failing",
      detail: LINE,
    });
    expect(w.files.get("/r/app/.operatari/run-report.md")).toContain(LINE);
    expect(sum.cards.map((c) => c.outcome.kind)).toEqual([
      "merged",
      "not-run",
      "not-run",
    ]);
  });

  it("are told even when the last card is already done", async () => {
    const sum = await world(25).run();
    expect(sum.cards.every((c) => c.outcome.kind === "merged")).toBe(true);
    expect(sum.stopReason).toBe("github-failing");
  });

  it("stop nothing when they pass, when told to go on, or when every card is a pull request", async () => {
    expect((await world(Infinity).run()).stopReason).toBe("complete");
    expect((await world(0).run({ goOnFailing: true })).stopReason).toBe(
      "complete",
    );
    const prs = world(0);
    const config = { riskPaths: {}, deliver: "pr" as const };
    expect((await prs.run({ config })).stopReason).toBe("complete");
    expect(prs.asked()).toBe(0);
  });
});
