import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// @ts-expect-error plain JS, installed with the skill
import { findFaults, longestChain, readCard } from "./templates/skills/plan/faults.mjs";
// @ts-expect-error plain JS, installed with the skill
import { renderCard } from "./templates/skills/plan/plan.mjs";

const script = resolve(__dirname, "templates/skills/plan/faults.mjs");

type Card = { id: string; files: string[]; dependsOn?: string[]; creates?: string[]; lines?: number };
const repo: Record<string, string> = {
  "src/a.ts": 'import { b } from "./b.js";',
  "src/b.ts": "",
  "src/ui/Day.tsx": 'import "../b"; import x from "react";',
  "src/b.test.ts": 'import { b } from "./b";',
  "old/app/package.json": "{}",
};
const look = (cards: Card[]) =>
  findFaults(
    { cards, riskPaths: { dependencies: ["**/package.json"] } },
    { files: Object.keys(repo), read: (f: string) => repo[f] ?? "" },
  ) as { fix: string[]; look: string[] };

describe("a plan checked against the repo", () => {
  it("names a file that doesn't exist, and the one it may mean", () => {
    const { fix } = look([{ id: "T-1", files: ["src/Day.tsx", "src/ui", "src/**/*.ts"] }]);
    expect(fix).toHaveLength(1);
    expect(fix[0]).toContain("src/Day.tsx (there is src/ui/Day.tsx)");
  });

  it("takes a file a card makes, for it and for the cards that wait for it", () => {
    const makes = { id: "T-1", files: ["src/new.ts"], creates: ["src/new.ts"] };
    expect(look([makes, { id: "T-2", files: ["src/new.ts"], dependsOn: ["T-1"] }]).fix).toEqual([]);
    expect(look([makes, { id: "T-2", files: ["src/new.ts"] }]).fix).toEqual([
      "T-2 names src/new.ts, which T-1 makes: let it depend on T-1",
    ]);
  });

  it("finds a protected file inside a folder, not one the card names", () => {
    expect(look([{ id: "T-1", files: ["old/"] }]).fix[0]).toContain(
      "old, which holds old/app/package.json (dependencies)",
    );
    expect(look([{ id: "T-1", files: ["old/", "old/app/package.json"] }]).fix).toEqual([]);
  });

  it("lists the code and tests that use what a card changes, and aren't on its list", () => {
    expect(look([{ id: "T-1", files: ["src/b.ts", "src/a.ts"] }]).look).toEqual([
      "T-1 changes what these use. tests: src/b.test.ts; code: src/ui/Day.tsx",
    ]);
  });

  it("follows imports written from the root, in a workspace's package too", () => {
    const files: Record<string, string> = {
      "src/data/sent.ts": "",
      "src/sample/sent.test.ts": 'import { sent } from "@/data/sent";',
      "apps/web/src/data/day.ts": "",
      "apps/web/src/pages/day.tsx": 'import { day } from "@/data/day";',
    };
    const at = (file: string) =>
      (findFaults({ cards: [{ id: "T-1", files: [file] }] }, { files: Object.keys(files), read: (f: string) => files[f] ?? "" }) as { look: string[] }).look;
    expect(at("src/data/sent.ts")).toEqual(["T-1 changes what these use. tests: src/sample/sent.test.ts"]);
    expect(at("apps/web/src/data/day.ts")).toEqual(["T-1 changes what these use. code: apps/web/src/pages/day.tsx"]);
  });

  it("shows a long chain with its share of the work, and a file several cards wait for", () => {
    const cards: Card[] = [1, 2, 3, 4, 5].map((n) => ({
      id: `T-${n}`,
      files: ["src/ui/Day.tsx"],
      lines: 100,
      ...(n > 1 ? { dependsOn: [`T-${n - 1}`] } : {}),
    }));
    cards.push({ id: "T-6", files: ["src/a.ts"], lines: 500 });
    const said = look(cards).look;
    expect(said[0]).toContain("5 cards follow one another, 50% of the work");
    expect(said[0]).toContain("T-1 > T-2 > T-3 > T-4 > T-5");
    expect(said[1]).toContain("5 cards name src/ui/Day.tsx");
    expect(look(cards.slice(1)).look.join()).not.toContain("follow one another");
  });

  it("ends on cards that wait for each other", () => {
    const loop = [
      { id: "T-1", dependsOn: ["T-2"] },
      { id: "T-2", dependsOn: ["T-1"] },
    ];
    expect((longestChain(loop) as { ids: string[] }).ids.length).toBeGreaterThan(0);
  });

  it("reads the same from a card file, new files included", () => {
    const text = renderCard(
      { id: "T-7", title: "t", why: "w", files: ["src/a.ts", "src/n.ts"], creates: ["src/n.ts"], dependsOn: ["T-1", "T-2"] },
      { date: "2026-12-27" },
    ) as string;
    expect(readCard(text)).toEqual({
      id: "T-7",
      dependsOn: ["T-1", "T-2"],
      files: ["src/a.ts", "src/n.ts"],
      creates: ["src/n.ts"],
    });
  });

  it("runs on a repo's cards from the command line", () => {
    const dir = mkdtempSync(join(tmpdir(), "faults-"));
    const put = (f: string, text: string) => {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    };
    for (const [f, text] of Object.entries(repo)) put(f, text);
    put("operatari.json", JSON.stringify({ riskPaths: { dependencies: ["**/package.json"] } }));
    put("cards/T-1.md", renderCard({ id: "T-1", title: "t", why: "w", files: ["old"] }, { date: "d" }) as string);
    put("cards/T-2.md", renderCard({ id: "T-2", title: "t", why: "w", files: ["src/a.ts"] }, { date: "d" }) as string);
    for (const args of [["init", "-q"], ["add", "-A"]]) spawnSync("git", args, { cwd: dir });
    const run = (...a: string[]) => spawnSync(process.execPath, [script, ...a], { cwd: dir, encoding: "utf8" });
    const bad = run("cards/T-1.md", "cards/T-2.md");
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain("Fix before the cards run:\n- T-1 names old, which holds");
    expect(run("cards/T-2.md")).toMatchObject({ status: 0, stdout: "Nothing found.\n" });
    expect(run().status).toBe(2);
  });
});
