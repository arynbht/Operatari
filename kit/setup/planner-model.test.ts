import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { applyTemplates, SOURCE } from "../install.mjs";
import { PLAN_COMMAND, setPlanner, withoutModel } from "./planner-model.mjs";

const template = readFileSync(join(SOURCE, "templates/skills/plan/SKILL.md"), "utf8");
const dirs: string[] = [];
const repo = (text?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "planner-"));
  dirs.push(dir);
  if (text !== undefined) {
    mkdirSync(dirname(join(dir, PLAN_COMMAND)), { recursive: true });
    writeFileSync(join(dir, PLAN_COMMAND), text);
  }
  return dir;
};
const read = (dir: string) => readFileSync(join(dir, PLAN_COMMAND), "utf8");
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("models.roles.planner", () => {
  it("goes into the repo's own /plan, and nothing else there changes", () => {
    const dir = repo(template);
    expect(setPlanner(dir, { model: "sonnet", effort: "medium" })).toBe("planner: /plan runs on sonnet, medium");
    expect(read(dir)).toMatch(/^---\nname: plan\n[\s\S]*?\nmodel: sonnet\neffort: medium\n---\n/);
    expect(withoutModel(read(dir))).toBe(withoutModel(template));
  });

  it("keeps CRLF, and gives a /plan from before this setting its lines", () => {
    const old = withoutModel(template).replaceAll("\n", "\r\n");
    const dir = repo(old);
    setPlanner(dir, { model: "opus", effort: "high" });
    expect(read(dir)).toContain("\r\nmodel: opus\r\neffort: high\r\n---\r\n");
    expect(withoutModel(read(dir))).toBe(old);
  });

  it("says so when it can change nothing", () => {
    expect(setPlanner(repo(), { model: "opus", effort: "high" })).toContain("changes nothing");
  });

  it("is no difference to the kit: a re-run leaves the picked model alone", () => {
    const dir = repo(template);
    setPlanner(dir, { model: "sonnet", effort: "medium" });
    const r = applyTemplates({ repo: dir, target: join(dir, "no-user-level") });
    expect(r.same).toContain(PLAN_COMMAND);
    expect(read(dir)).toContain("model: sonnet");
  });
});
