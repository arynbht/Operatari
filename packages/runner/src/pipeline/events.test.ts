import { describe, expect, it } from "vitest";

import {
  claudeJson,
  fakeGit,
  fakePipelineDeps,
  fakeProc,
  ok,
} from "./fakes.js";
import { runCard } from "./run-card.js";
import type { ProcessSpec, RunEvent } from "./types.js";

const approve = JSON.stringify({ approved: true, findings: [] });
const reviewer = (s: ProcessSpec) =>
  s.input?.includes("Commit to review") === true;

function run(
  emit?: (e: RunEvent) => void,
  over: {
    reviews?: string[];
    card?: string;
    bugs?: string;
    /** Filled with what each agent was told. */
    briefs?: string[];
  } = {},
) {
  const reviews = [...(over.reviews ?? [])];
  const { git } = fakeGit([
    [(a) => a[0] === "diff", ok("M\tsrc/a.ts")],
    [(a) => a[0] === "rev-parse" && a[1] === "--abbrev-ref", ok("develop\n")],
    [(a) => a[0] === "rev-parse", ok("sha1\n")],
  ]);
  const { proc } = fakeProc((s) => {
    if (s.bin !== "claude") return {};
    over.briefs?.push(s.input ?? "");
    const result = reviewer(s) ? (reviews.shift() ?? approve) : "built";
    return { stdout: claudeJson({ result }) };
  });
  const deps = fakePipelineDeps(git, proc, emit ? { emit } : {});
  const { readText } = deps.fs;
  deps.fs.readText = (p) => {
    const text = p.endsWith("CARD.md")
      ? over.card
      : p.endsWith("bugs.md")
        ? over.bugs
        : undefined;
    return text === undefined ? readText(p) : Promise.resolve(text);
  };
  return runCard(deps, {
    repoPath: "/r/app",
    cardId: "c1",
    cardPath: "CARD.md",
    filesInScope: ["src/"],
    gate: "low",
    platform: "linux",
    config: { riskPaths: {} },
  });
}

describe("runCard events", () => {
  it("tells what the builder parked and the last review noted, each once, a crash as urgent", async () => {
    const events: RunEvent[] = [];
    const note = (text: string) => ({ severity: "note", text });
    const answers = [
      {
        approved: false,
        findings: [
          {
            severity: "blocking",
            where: "src/a.ts:1",
            evidence: "npm test fails",
            text: "wrong total",
          },
          note("said better next time"),
          note("[crash] an empty list breaks the page"),
        ],
      },
      {
        approved: true,
        findings: [
          note("a stale comment"),
          note("[crash] an empty list breaks the page"),
        ],
      },
    ];
    const r = await run((e) => events.push(e), {
      reviews: answers.map((a) => JSON.stringify(a)),
      card: "# Card\n\n## Parked\n\n- the footer link is dead\n- none\n",
    });
    expect(r.outcome.kind).toBe("merged");
    expect(events.filter((e) => e.type === "noticed")).toEqual([
      {
        type: "noticed",
        cardId: "c1",
        by: "builder",
        text: "the footer link is dead",
      },
      {
        type: "noticed",
        cardId: "c1",
        by: "reviewer",
        text: "[crash] an empty list breaks the page",
        urgent: true,
      },
      {
        type: "noticed",
        cardId: "c1",
        by: "reviewer",
        text: "a stale comment",
      },
    ]);
    const verdicts = events.filter((e) => e.type === "verdict");
    expect(verdicts.map((v) => v.findings?.length)).toEqual([3, 2]);
    expect(verdicts[0]?.findings?.[0]).toMatchObject({ text: "wrong total" });
  });

  it("keeps the proof that a change is safe in the report, off the owner's list", async () => {
    const events: RunEvent[] = [];
    const note = (text: string) => ({
      severity: "note",
      where: "src/a.ts:1",
      text,
    });
    const proof = "The change is safe because it only reads. I ran the test.";
    const answer = {
      approved: true,
      findings: [note(proof), note("Unproven: how it looks on a phone")],
    };
    const r = await run((e) => events.push(e), {
      reviews: ["```json\n" + JSON.stringify(answer) + "\n```"],
    });
    expect(r.notes).toContain(`src/a.ts:1: ${proof}`);
    expect(events.filter((e) => e.type === "noticed")).toEqual([
      {
        type: "noticed",
        cardId: "c1",
        by: "reviewer",
        text: "src/a.ts:1: Unproven: how it looks on a phone",
      },
    ]);
  });

  it("tells each agent what is on the owner's list, decided or not", async () => {
    const briefs: string[] = [];
    const events: RunEvent[] = [];
    await run((e) => events.push(e), {
      briefs,
      card: "# Card\n\n## Parked\n\n- a dead link\n",
      bugs: "# Bugs\n\n- [T-1, builder, 2026-12-27] an empty list breaks the page\n  Decision: drop\n- [T-2, reviewer, 2026-12-27] a dead link\n  Decision:\n",
    });
    expect(briefs).toHaveLength(2);
    // Said again word for word, it is no news either.
    expect(events.filter((e) => e.type === "noticed")).toEqual([]);
    for (const b of briefs)
      expect(b).toContain(
        "Don't park or note them again, in other words either:\n- an empty list breaks the page\n- a dead link",
      );
  });

  it("emits agent, check and verdict events in order", async () => {
    const events: RunEvent[] = [];
    const r = await run((e) => events.push(e));
    expect(r.outcome.kind).toBe("merged");
    expect(events.map((e) => e.type)).toEqual([
      "agent-started",
      "agent-finished",
      "check-finished",
      "agent-started",
      "agent-finished",
      "verdict",
      "note",
    ]);
    expect(events[5]).toEqual({
      type: "verdict",
      cardId: "c1",
      approved: true,
      blocking: 0,
    });
  });

  it("a throwing listener does not change the outcome", async () => {
    const r = await run(() => {
      throw new Error("boom");
    });
    expect(r.outcome.kind).toBe("merged");
  });
});
