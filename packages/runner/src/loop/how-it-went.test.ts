import { describe, expect, it } from "vitest";

import type { RunEvent } from "../pipeline/types.js";
import { countModel, howItWent, stepIn } from "./how-it-went.js";
import { createLive, readLive } from "./live.js";
import type { CardState, RunState, StateStore } from "./types.js";

const card = (cardId: string, over: Partial<CardState> = {}): CardState => ({
  card: { cardId, cardPath: "", cardText: "", filesInScope: [], gate: "low" },
  status: "done",
  outcome: { kind: "merged", sha: "abc" },
  ...over,
});
const run = (cards: CardState[]): RunState => ({
  v: 1,
  runId: "run-1",
  startedAt: 0,
  status: "complete",
  usage: { cards: 0, reviewableLines: 0 },
  cards,
});

describe("how a run went", () => {
  it("counts a card as alone only when nobody helped it", () => {
    const open = card("T-3", { status: "running" });
    delete open.outcome;
    const state = run([card("T-1"), card("T-2"), open]);
    stepIn(state, 5, { how: "answer", cardId: "T-2" });
    stepIn(state, 6, { how: "restart" });
    open.outcome = { kind: "merged", sha: "def" };
    state.workedMs = 90 * 60_000;
    const text = howItWent(state);
    expect(text).toContain("nobody stepping in: 1 of 3 (33%)");
    expect(text).toContain("stepped in: 2 times (1 answer, 1 restart)");
    expect(text).toContain("Working time: 90 min");
  });

  it("says why lanes stood empty, and nothing when they didn't", () => {
    const state = run([card("T-1")]);
    expect(howItWent(state)).not.toContain("empty");
    state.emptyMs = { busy: 4 * 60_000, others: 11 * 60_000 };
    expect(howItWent(state)).toContain(
      "A lane stood empty with cards left: 15 min (this computer was busy 4 min, the cards left had to wait for others 11 min)",
    );
  });

  it("adds up what each model cost", () => {
    const state = run([card("T-1")]);
    const done = (model: string, costUsd: number) =>
      ({ type: "agent-finished", cardId: "T-1", model, costUsd }) as RunEvent;
    countModel(state, done("sonnet", 1));
    countModel(state, done("sonnet", 0.5));
    countModel(state, done("opus", 2));
    expect(howItWent(state)).toContain(
      "By model: opus $2.00 (1 run), sonnet $1.50 (2 runs)",
    );
  });
});

describe("what a card's agent is doing now", () => {
  it("is written over, not added to, and goes when the agent ends", async () => {
    const files = new Map<string, string>();
    const store = {
      writeAtomic: (p: string, t: string) => {
        files.set(p, t);
        return Promise.resolve();
      },
    } as unknown as StateStore;
    const live = createLive({
      store,
      repoPath: "/r",
      runId: "run-1",
      now: () => 0,
    });
    const now = () =>
      readLive([...files.values()][0], "run-1").get("T-1")?.text;
    const doing = (text: string) =>
      live.event({ type: "agent-doing", cardId: "T-1", role: "builder", text });
    doing("Reading a.ts");
    doing("Editing a.ts");
    await live.flush();
    expect(now()).toBe("Editing a.ts");
    live.event({ type: "agent-finished", cardId: "T-1" } as RunEvent);
    await live.flush();
    expect(now()).toBeUndefined();
    expect(readLive([...files.values()][0], "run-2").size).toBe(0);
  });
});
