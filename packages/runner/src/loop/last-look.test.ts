import { describe, expect, it } from "vitest";

import { fakeProc } from "../pipeline/fakes.js";
import type { Outcome, ProcessSpec } from "../pipeline/types.js";
import { worktreePath } from "../pipeline/worktree.js";
import { ends, laneCard, laneInput, laneWorld } from "./lane-fakes.js";
import { readFindings } from "./last-look.js";
import { runLoop } from "./run-loop.js";
import type { LoopCard, LoopInput } from "./types.js";

// At the end of a run a tester, and sometimes an attacker, look at all of it together.

const PLACE = worktreePath("/r/app", "last-look");
const pr: Outcome = { kind: "pr-opened", url: "https://x.test/pull/7" };
const answer = (findings: object[]) =>
  `\`\`\`json\n${JSON.stringify({ tried: ["opened it"], findings })}\n\`\`\``;
const BROKEN = {
  severity: "broken",
  what: "c1: the total is wrong",
  how: "add 2 and 2, it says 5",
};

const roleOf = (s: ProcessSpec): string =>
  /ROLE (\w+)/.exec(
    s.args[s.args.indexOf("--append-system-prompt") + 1]!,
  )?.[1] ?? "";

async function run(
  o: {
    says?: string;
    outcomes?: Record<string, Outcome>;
    cards?: LoopCard[];
    changed?: string;
    roles?: string[];
    config?: Partial<LoopInput["config"]>;
    conflict?: string;
  } = {},
) {
  const w = laneWorld({
    ...(o.outcomes ? { outcomes: o.outcomes } : {}),
    git: [
      [
        (a) => a[0] === "merge" && a.includes(o.conflict ?? "(none)"),
        { code: 1 },
      ],
      [
        (a) => a[0] === "diff" && a[1] === "--name-only",
        { stdout: `${o.changed ?? "src/a.ts"}\n` },
      ],
    ],
  });
  const p = fakeProc((s) =>
    s.bin === "claude"
      ? {
          stdout: JSON.stringify({
            type: "result",
            result: o.says ?? answer([]),
            total_cost_usd: 0.5,
          }),
        }
      : {},
  );
  w.deps.pipeline.proc = p.proc;
  const roles = o.roles ?? ["tester", "attacker"];
  const { readText } = w.deps.pipeline.fs;
  w.deps.pipeline.fs.readText = (path) => {
    const role = /agents\/operatari-(tester|attacker)\.md$/.exec(path)?.[1];
    if (!role) return readText(path);
    return roles.includes(role)
      ? Promise.resolve(`ROLE ${role}`)
      : Promise.reject(new Error("no file"));
  };
  const appended: string[] = [];
  w.deps.store.appendText = (path, text) => {
    if (path.endsWith("bugs.md")) appended.push(text);
    return Promise.resolve();
  };
  const sum = await w.clock.run(
    runLoop(
      w.deps,
      laneInput(o.cards ?? [laneCard("c1"), laneCard("c2")], {
        config: { riskPaths: { auth: ["src/auth/**"] }, ...o.config },
      }),
    ),
  );
  const agents = p.specs.filter((s) => s.bin === "claude");
  return {
    ...w,
    sum,
    agents,
    asked: agents.map(roleOf),
    bugs: appended.join(""),
    report: w.files.get("/r/app/.operatari/run-report.md") ?? "",
    git: w.calls.map((c) => c.args.join(" ")),
  };
}

describe("the last look at a run", () => {
  it("has a tester use everything together, and the owner reads what it found", async () => {
    const r = await run({ says: answer([BROKEN]) });
    expect(r.asked).toEqual(["tester"]);
    expect(r.agents[0]).toMatchObject({ cwd: PLACE });
    expect(r.agents[0]?.input).toContain(
      "cards/c1.md, its changes: git diff m1~1..m1",
    );
    expect(ends(r.sum)).toEqual(["merged", "merged"]);
    expect(r.report).toContain(
      "BROKEN: c1: the total is wrong\n  How: add 2 and 2",
    );
    expect(r.report).toContain("- Cost: $0.50");
    expect(r.bugs).toContain("[whole run, tester, ");
    expect(r.bugs).toContain("[broken] c1: the total is wrong");
    expect(r.git.at(-1)).toBe("worktree prune");
  });

  it("puts the work that waits as a pull request in it, and says what didn't fit", async () => {
    const r = await run({ outcomes: { c1: pr, c2: pr }, conflict: "card/c2" });
    expect(r.git).toContain("merge --no-edit card/c1");
    expect(r.git).toContain("merge --abort");
    expect(r.agents[0]?.input).toContain("git diff develop...card/c1");
    expect(r.agents[0]?.input).not.toContain("card/c2");
    expect(r.report).toContain("Not looked at, because it conflicts: card/c2");
  });

  it("sends the attacker only when a file of sign-in, money or personal data changed", async () => {
    const r = await run({ changed: "src/auth/session.ts" });
    expect(r.asked).toEqual(["tester", "attacker"]);
    expect(r.agents[1]?.input).toContain("- src/auth/session.ts");
  });

  it("lets neither edit a file", async () => {
    const r = await run();
    const args = r.agents[0]!.args;
    expect(args[args.indexOf("--disallowedTools") + 1]).toContain("Edit,Write");
  });

  it.each([
    ["no role file is there", { roles: [] }],
    ["operatari.json turns both off", { config: { lastLook: [] } }],
    [
      "every card is of the fast lane",
      { cards: [laneCard("c1", { fast: true })] },
    ],
    [
      "nothing was made",
      {
        outcomes: {
          c1: { kind: "held", reason: "stop-and-ask", detail: "x" } as Outcome,
        },
        cards: [laneCard("c1")],
      },
    ],
  ])("does nothing when %s", async (_, o) => {
    const r = await run(o);
    expect(r.agents).toEqual([]);
    expect(r.git.join()).not.toContain("last-look");
  });

  it("says so when the answer can't be read, and the run still ends well", async () => {
    const r = await run({ says: "I got lost" });
    expect(r.sum.stopReason).toBe("complete");
    expect(r.report).toContain("No answer: no readable answer");
    expect(r.report).not.toContain("Found nothing wrong");
  });

  it("calls nothing broken that nobody can see again", () => {
    const r = readFindings(
      answer([BROKEN, { severity: "broken", what: "odd" }]),
    );
    expect(r?.findings.map((f) => f.severity)).toEqual(["broken", "note"]);
  });
});
