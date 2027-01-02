import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { AREAS, bigPlanMissing, briefMissing, past, pastLine } from "./templates/skills/plan/brief.mjs";
import { findFaults } from "./templates/skills/plan/faults.mjs";

const skill = (name: string) => fileURLToPath(new URL(`./templates/skills/plan/${name}`, import.meta.url));
const template = readFileSync(skill("BRIEF.md"), "utf8");
const folder = () => mkdtempSync(join(tmpdir(), "brief-"));

const BRIEF = `# Invoices

Accepted: 2027-01-01, "yes, go"

## Who it is for
People who bill by the hour.
## What they can do
- Send an invoice.
## What it won't do
- Take card payments.
## What it keeps, and where
- Clients, on their own computer.
## What it is built with
- React, as the other apps.
## Stages
1. First invoice: someone can send one.
## It worked if
- One was paid.
## Not settled
- nothing
`;
const areas = (o: Record<string, unknown> = {}) => ({ ...Object.fromEntries(AREAS.map((a: string) => [a, "doesn't apply, because it is a test"])), ...o });
const cards = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `T-${i + 1}`, title: "feat: x", why: "y", files: ["a.ts"], criteria: [{ text: "x", check: "`pnpm test`" }], lines: 100 }));
const stage = { name: "First invoice", usable: "someone can send one" };

describe("the brief", () => {
  it("is refused as the empty template, for every part and for not being accepted", () => {
    const said = briefMissing(template).join("\n");
    for (const part of ["Who it is for", "What they can do", "Stages", "For a business client"]) expect(said).toContain(`<placeholder> under "${part}"`);
    expect(said).toContain("haven't accepted");
  });

  it("is ready once it is written and accepted, without the parts that don't apply", () => {
    expect(briefMissing(BRIEF)).toEqual([]);
    expect(briefMissing(BRIEF.replace(/^Accepted.*$/m, "Accepted:"))).toHaveLength(1);
    expect(briefMissing(BRIEF.replace("- One was paid.\n", ""))).toEqual(['the brief has nothing under "It worked if"']);
  });
});

describe("a big plan", () => {
  const lacks = (plan: object, text: string | undefined = BRIEF) => bigPlanMissing(plan, () => text) as string[];

  it("asks nothing of a small one", () => {
    expect(lacks({ cards: cards(10) })).toEqual([]);
  });

  it("needs a brief past ten cards, or where it was agreed, and the areas either way", () => {
    expect(lacks({ cards: cards(11), areas: areas() })[0]).toMatch(/^11 cards and no "brief"/);
    expect(lacks({ cards: cards(11), brief: { none: "the day doc of 2027-01-01" }, areas: areas() })).toEqual([]);
    expect(lacks({ cards: cards(11), brief: { none: "the day doc" } })).toHaveLength(15);
  });

  it("needs the brief accepted and the stage named, however few cards it has", () => {
    const plan = { cards: cards(2), brief: "b.md", stage, areas: areas({ security: ["T-1"] }) };
    expect(lacks(plan)).toEqual([]);
    expect(bigPlanMissing(plan, () => undefined)).toEqual(["there is no b.md"]);
    expect(lacks(plan, template).length).toBeGreaterThan(3);
    expect(lacks({ ...plan, stage: { name: "x" } })[0]).toContain('no "stage"');
  });

  it("takes an area's cards or a reason, and nothing vague", () => {
    const at = (security: unknown) => lacks({ cards: cards(2), brief: "b.md", stage, areas: areas({ security }) });
    expect(at("already: CI scans every pull request")).toEqual([]);
    expect(at("later: stage 2, no sign-in before it")).toEqual([]);
    for (const vague of ["n/a", "", "doesn't apply", [], undefined]) expect(at(vague)[0]).toContain("area security has no answer");
    expect(at(["T-9"])).toEqual(["area security names T-9, not in this plan"]);
  });

  it("isn't shown or approved without them, and shows them", () => {
    const dir = folder();
    const run = (cmd: string, plan: object, ...more: string[]) => {
      writeFileSync(join(dir, "plan.json"), JSON.stringify(plan));
      return spawnSync(process.execPath, [skill("plan.mjs"), cmd, "plan.json", ...more], { cwd: dir, encoding: "utf8" });
    };
    const plan = { date: "2027-01-01", pushback: { none: "x" }, cards: cards(2), brief: "b.md", stage, areas: areas({ security: ["T-1", "T-2"] }) };
    for (const r of [run("render", plan), run("approve", plan, "go")]) expect([r.status, r.stderr.trim()]).toEqual([1, "there is no b.md"]);
    writeFileSync(join(dir, "b.md"), BRIEF);
    const page = run("render", plan).stdout;
    expect(page).toContain("This stage, First invoice, is done when: someone can send one.");
    expect(page).toContain("| security | T-1, T-2 |");
    expect(run("approve", plan, "go").status).toBe(0);
  });
});

describe("past guesses", () => {
  const repo = (results: number[], { guess = 300, alike = false } = {}) => {
    const dir = folder();
    mkdirSync(join(dir, "days"));
    mkdirSync(join(dir, ".operatari/metrics"), { recursive: true });
    writeFileSync(join(dir, "days/2027-01-01-plan.json"), JSON.stringify({ cards: results.map((_, i) => ({ id: `T-${i}`, lines: alike ? guess : guess * (i % 2 ? 1 : 0.5) })) }));
    const lines = results.map((n, i) => JSON.stringify({ id: `T-${i}`, lines: n, start: "2027-01-01T00:00:00Z", end: "2027-01-01T00:08:00Z", cost_usd: 2 }));
    writeFileSync(join(dir, ".operatari/metrics/cards.ndjson"), `${lines.join("\n")}\n{"half a li`);
    return dir;
  };

  it("says how far off they were, and what to multiply by", () => {
    expect(pastLine(repo([300, 600, 450, 600, 300]))).toBe(
      "The last 5 cards with a guess in days/ were guessed at 1050 lines and came out at 2250. The middle one was 2.0 times its guess: multiply your own guess by 2.0. Half of them came out between 300 and 600 lines. A card took about 8 minutes and cost $2.00.",
    );
    expect(pastLine(repo([150, 310, 150, 290, 150]))).toContain("so guess as you did");
  });

  it("doesn't multiply guesses that were all the same: they were the old limit", () => {
    expect(pastLine(repo([600, 900, 1300, 460, 800], { alike: true }))).toMatch(/guesses were all about the same, so go by what was built\. Half of them came out between 600 and 900 lines/);
  });

  it("looks at the last thirty only, and says so when there are too few", () => {
    expect(past(repo(Array.from({ length: 40 }, (_, i) => (i < 10 ? 9000 : 300)), { alike: true }))).toMatchObject({ cards: 30, times: 1 });
    expect(pastLine(repo([600, 600]))).toMatch(/^Fewer than five/);
    expect(pastLine(folder())).toMatch(/^Fewer than five/);
  });
});

describe("where a screen's data comes from", () => {
  const files = ["src/day.tsx", "src/server/day.ts", "src/server/auth.ts"];
  const check = (...list: object[]) =>
    findFaults({ cards: list.map((c, i) => ({ id: `T-${i + 1}`, files: ["src/day.tsx"], ...c })), riskPaths: { auth: ["**/auth.ts"] } }, { files, read: () => "" }) as { fix: string[]; look: string[] };

  it("has to be said for a screen, and not for a new look", () => {
    expect(check({ ui: true }).fix[0]).toMatch(/^T-1 changes a screen and doesn't say what gives it its data/);
    expect(check({ ui: true, redesign: true }, {}).fix).toEqual([]);
    expect(check({ ui: true, data: "none: only the words change" }).fix).toEqual([]);
  });

  it("has to exist, or be made by it or by a card before it", () => {
    expect(check({ ui: true, data: ["src/server/day.ts"] }).fix).toEqual([]);
    expect(check({ ui: true, data: ["src/server/week.ts"] }).fix[0]).toContain("doesn't exist and no card before it makes");
    const maker = { files: ["src/server/week.ts"], creates: ["src/server/week.ts"] };
    expect(check(maker, { ui: true, data: ["src/server/week.ts"], dependsOn: ["T-1"] }).fix).toEqual([]);
  });

  it("is pointed out when only I may change it and the card doesn't name it", () => {
    expect(check({ ui: true, data: ["src/server/auth.ts"] }).look[0]).toBe("T-1 reads src/server/auth.ts (auth). If it has to change that, name it in the card's files");
  });
});
