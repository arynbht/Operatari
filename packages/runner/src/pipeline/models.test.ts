import { describe, expect, it, vi } from "vitest";

import { parseClaudeResult } from "./agent.js";
import { hardBuilder } from "./builder-model.js";
import { claudeJson, fakeGit, fakePipelineDeps, fakeProc } from "./fakes.js";
import { narrate } from "./narrate.js";
import type { CardRunInput, RunEvent } from "./types.js";

const HARD = { model: "opus", effort: "high" };
const input = (over: Partial<CardRunInput> = {}): CardRunInput => ({
  repoPath: "/r",
  cardId: "T-1",
  cardPath: "cards/T-1.md",
  filesInScope: ["src/home.tsx"],
  gate: "low",
  config: {
    riskPaths: { auth: ["**/auth/**"], dependencies: ["**/package.json"] },
    models: {
      roles: {
        builderHard: HARD,
        narrator: { model: "haiku", effort: "low" },
      },
    },
  },
  ...over,
});
const easy = { redesign: false, triesSoFar: 0 };

describe("the builder a card gets", () => {
  it("is the everyday one for everyday work", () => {
    expect(hardBuilder(input(), easy)).toBeUndefined();
    expect(
      hardBuilder(input({ filesInScope: ["package.json"] }), easy),
    ).toBeUndefined();
  });

  it("is the stronger one for a redesign, sign-in and a third try", () => {
    expect(hardBuilder(input(), { ...easy, redesign: true })).toBe(HARD);
    expect(
      hardBuilder(input({ filesInScope: ["src/auth/login.ts"] }), easy),
    ).toBe(HARD);
    expect(hardBuilder(input(), { ...easy, triesSoFar: 1 })).toBeUndefined();
    expect(hardBuilder(input(), { ...easy, triesSoFar: 2 })).toBe(HARD);
  });

  it("stays the everyday one in a repo that names no stronger one", () => {
    const config = { riskPaths: {} };
    expect(
      hardBuilder(input({ config }), { redesign: true, triesSoFar: 5 }),
    ).toBeUndefined();
  });
});

describe("a streamed result", () => {
  const read = (stdout: string, stderr = "", code = 0) =>
    parseClaudeResult("builder", stdout, stderr, code, 1);

  it("is found among the events, also when more follow it", () => {
    const usage = {
      "claude-haiku-5-5": { costUSD: 0.01 },
      "claude-sonnet-5-6": { costUSD: 0.24 },
    };
    const r = read(
      [
        '{"type":"system","subtype":"init"}',
        claudeJson({ modelUsage: usage }),
        '{"type":"system","subtype":"task_summary"}',
      ].join("\n"),
    );
    expect(r).toMatchObject({
      kind: "ok",
      text: "done",
      costUsd: 0.25,
      model: "claude-sonnet-5-6",
    });
  });

  it("is not a usage limit because a file the agent read speaks of one", () => {
    const event = '{"type":"user","message":"rate limit reached, 429"}';
    expect(read(event, "", 1).kind).toBe("unparseable");
    expect(read(event, "Claude usage limit reached", 1).kind).toBe(
      "usage-limit",
    );
  });
});

describe("the sentence on a card", () => {
  const say = async (answer: string, text = "Built the form.") => {
    const events: RunEvent[] = [];
    const { proc, specs } = fakeProc(() => ({ stdout: answer }));
    const deps = fakePipelineDeps(fakeGit().git, proc, {
      emit: (e) => events.push(e),
    });
    await narrate(deps, input(), { role: "builder", text });
    return { events, specs };
  };

  it("comes from the cheap model, with no tools, on one line", async () => {
    const { events, specs } = await say(
      claudeJson({ result: "The form is built.\nOne test fails." }),
    );
    expect(events).toMatchObject([
      {
        type: "said",
        cardId: "T-1",
        text: "The form is built. One test fails.",
      },
    ]);
    const args = specs[0]?.args ?? [];
    expect(args[args.indexOf("--model") + 1]).toBe("haiku");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
  });

  it("is not one of the card's own processes, which end with the card", async () => {
    const card = fakeProc(() => ({ stdout: "" }));
    const aside = fakeProc(() => ({ stdout: claudeJson({ result: "Done." }) }));
    const deps = fakePipelineDeps(fakeGit().git, card.proc, {
      asideProc: aside.proc,
    });
    await narrate(deps, input(), { role: "builder", text: "x" });
    expect(card.specs).toEqual([]);
    expect(aside.specs[0]?.cwd).toBe("/r");
  });

  it("is left out when the model fails, and never throws", async () => {
    expect((await say("nonsense")).events).toEqual([]);
    const proc = { run: vi.fn().mockRejectedValue(new Error("no claude")) };
    const deps = fakePipelineDeps(fakeGit().git, proc);
    await expect(
      narrate(deps, input(), { role: "builder", text: "x" }),
    ).resolves.toBeUndefined();
  });
});
