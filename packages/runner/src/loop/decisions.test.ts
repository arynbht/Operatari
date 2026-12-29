import { expect, it } from "vitest";

import { laneCard, laneInput, laneWorld } from "./lane-fakes.js";
import { resume, runLoop } from "./run-loop.js";
import { parseRunState } from "./store.js";

it("gives the owner's decisions to every card, and a resume keeps and adds to them", async () => {
  const w = laneWorld();
  const told: Array<string[] | undefined> = [];
  const { runCardFn } = w.deps;
  w.deps.runCardFn = (d, i) => {
    told.push(i.decisions);
    return runCardFn!(d, i);
  };
  const input = laneInput([laneCard("T-1"), laneCard("T-2")], {
    decisions: ["no new names"],
    limits: { maxCards: 1 },
  });
  await w.clock.run(runLoop(w.deps, input));
  expect(told).toEqual([["no new names"]]);
  const saved = parseRunState(w.files.get("/r/app/.rachetari/run.json"))!;
  await w.clock.run(
    resume(
      w.deps,
      laneInput([], { decisions: ["no new names", "blue"] }),
      saved,
    ),
  );
  expect(told[1]).toEqual(["no new names", "blue"]);
});
