import { describe, expect, it } from "vitest";

import type { Outcome } from "../pipeline/types.js";
import {
  ends,
  laneCard,
  laneInput,
  laneWorld,
  merged,
  MIN,
  together,
} from "./lane-fakes.js";
import { askRun, type RunRequest } from "./requests.js";
import { runLoop } from "./run-loop.js";
import type { LoopCard, LoopInput } from "./types.js";

// The owner answers, adds cards and ends a run while it is going. No restart.

const QUESTIONS = "/r/app/.rachetari/questions.md";
const asks: Outcome = {
  kind: "held",
  reason: "builder-question",
  detail: "Which colour?",
};

function world(o: Parameters<typeof laneWorld>[0] = {}) {
  const outcomes: Record<string, Outcome> = { ...o.outcomes };
  const w = laneWorld({ ...o, outcomes });
  w.deps.store.appendText = (p, t) => {
    w.files.set(p, (w.files.get(p) ?? "") + t);
    return Promise.resolve();
  };
  const at = (min: number, act: () => void | Promise<void>) =>
    void w.clock.sleep(min * MIN).then(act);
  return {
    ...w,
    at,
    outcomes,
    answer: (id: string, text: string) => {
      const file = w.files.get(QUESTIONS) ?? "";
      const from = file.indexOf(`## ${id} `);
      const line = file.indexOf("Answer:", from);
      w.files.set(
        QUESTIONS,
        `${file.slice(0, line)}Answer: ${text}${file.slice(line + "Answer:".length)}`,
      );
      outcomes[id] = merged;
    },
    ask: (r: RunRequest) => askRun(w.deps.store, "/r/app", "run-1", r),
    run: (cards: LoopCard[], over: Partial<LoopInput> = {}) =>
      w.clock.run(
        runLoop(
          w.deps,
          laneInput(cards, {
            runId: "run-1",
            live: { stayOpen: true },
            ...over,
          }),
        ),
      ),
  };
}

describe("answers while the run is going", () => {
  it("carries on the card and the one behind it, beside a card still building", async () => {
    const w = world({ minutes: { a: 5, b: 60 }, outcomes: { a: asks } });
    w.at(10, () => w.answer("a", "blue"));
    const sum = await w.run([
      laneCard("a"),
      laneCard("b"),
      laneCard("c", { dependsOn: ["a"] }),
    ]);
    expect(ends(sum)).toEqual(["merged", "merged", "merged"]);
    const again = w.spans.filter((s) => s.id === "a")[1];
    // Answered at 10 min, steady for one, and seen within a look or two.
    expect(again?.from).toBeGreaterThanOrEqual(11 * MIN);
    expect(again?.from).toBeLessThan(12 * MIN);
    expect(together(again, w.span("b"))).toBe(true);
    expect(sum.state.cards[0]?.answers).toEqual([
      { question: "Which colour?", answer: "blue" },
    ]);
  });

  it("stays open with nothing running until the answer comes, and no time limit counts the wait", async () => {
    const w = world({ minutes: { a: 5 }, outcomes: { a: asks } });
    w.at(600, () => w.answer("a", "blue"));
    const sum = await w.run([laneCard("a")], { limits: { maxMinutes: 30 } });
    expect(ends(sum)).toEqual(["merged"]);
    expect(sum.stopReason).toBe("complete");
    expect(w.spans).toHaveLength(2);
    expect(w.events).toContainEqual({ type: "waiting", cardIds: ["a"] });
    expect(sum.state.waitingFor).toBeUndefined();
  });

  it("waits for a half-typed answer to be finished", async () => {
    const w = world({ minutes: { a: 1 }, outcomes: { a: asks } });
    w.at(10, () => w.answer("a", "bl"));
    w.at(10.75, () => {
      const f = w.files.get(QUESTIONS) ?? "";
      w.files.set(QUESTIONS, f.replace("Answer: bl", "Answer: blue"));
    });
    const sum = await w.run([laneCard("a")]);
    expect(sum.state.cards[0]?.answers?.[0]?.answer).toBe("blue");
  });

  it("takes an answer the shell says is whole at the next look", async () => {
    const w = world({ minutes: { a: 1 }, outcomes: { a: asks } });
    w.at(10, () => {
      w.answer("a", "blue");
      return w.ask({ type: "answered", cardId: "a" });
    });
    await w.run([laneCard("a")]);
    expect(w.spans[1]?.from).toBeLessThanOrEqual(10.25 * MIN);
  });

  it("ends as before when it is told not to stay open", async () => {
    const w = world({ outcomes: { a: asks } });
    const sum = await w.run([laneCard("a")], { live: { stayOpen: false } });
    expect(ends(sum)).toEqual(["builder-question"]);
  });
});

describe("cards added while the run is going", () => {
  const add = (card: LoopCard, now?: true): RunRequest => ({
    type: "add",
    cards: [card],
    ...(now ? { now } : {}),
  });

  it("start after the run's own cards, even with a lane free", async () => {
    const w = world({ minutes: { a: 20, b: 30 } });
    w.at(5, () => w.ask(add(laneCard("n"))));
    const sum = await w.run([laneCard("a"), laneCard("b")]);
    expect(ends(sum)).toEqual(["merged", "merged", "merged"]);
    expect(w.span("n")?.from).toBe(30 * MIN);
  });

  it("start in the next free lane with `now`, before the ones waiting", async () => {
    const w = world({ minutes: { a: 10, b: 10, c: 10 } });
    w.at(5, () => w.ask(add(laneCard("n"), true)));
    await w.run([laneCard("a"), laneCard("b"), laneCard("c")], { lanes: 1 });
    expect(w.order()).toEqual(["a", "n", "b", "c"]);
  });

  it("try a held card again from its new text, and free what it held", async () => {
    const w = world({
      minutes: { a: 5, b: 60 },
      outcomes: { a: { kind: "held", reason: "out-of-scope", detail: "x" } },
    });
    w.at(10, () => {
      w.outcomes.a = merged;
      return w.ask(add(laneCard("a", { filesInScope: ["src/more/"] }), true));
    });
    const sum = await w.run([
      laneCard("a"),
      laneCard("b"),
      laneCard("c", { dependsOn: ["a"] }),
    ]);
    expect(ends(sum)).toEqual(["merged", "merged", "merged"]);
    expect(sum.state.cards.map((c) => c.card.cardId)).toEqual(["a", "b", "c"]);
    expect(sum.state.cards[0]?.card.filesInScope).toEqual(["src/more/"]);
  });

  it("are left out when the run has them, or another run was asked", async () => {
    const w = world({ minutes: { a: 20 } });
    w.at(5, async () => {
      await w.ask(add(laneCard("a"), true));
      await askRun(w.deps.store, "/r/app", "run-0", add(laneCard("n")));
    });
    await w.run([laneCard("a")]);
    expect(w.order()).toEqual(["a"]);
  });
});

describe("finish, then stop", () => {
  it("lets the cards being worked on end, starts no other, and can be resumed", async () => {
    const w = world({ minutes: { a: 20, b: 30 } });
    w.at(5, () => w.ask({ type: "finish" }));
    const sum = await w.run([laneCard("a"), laneCard("b"), laneCard("c")], {
      lanes: 2,
    });
    expect(sum.stopReason).toBe("asked");
    expect(ends(sum)).toEqual(["merged", "merged", "not-run"]);
    const again = await w.clock.run(
      runLoop(
        w.deps,
        laneInput([], { live: { stayOpen: true } }),
        structuredClone(sum.state),
      ),
    );
    expect(ends(again)).toEqual(["merged", "merged", "merged"]);
  });

  it("ends a run that only waits for an answer", async () => {
    const w = world({ minutes: { a: 5 }, outcomes: { a: asks } });
    w.at(60, () => w.ask({ type: "finish" }));
    const sum = await w.run([laneCard("a")]);
    expect(sum.stopReason).toBe("asked");
    expect(ends(sum)).toEqual(["builder-question"]);
  });
});
