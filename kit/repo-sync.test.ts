import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { COMMANDS } from "./install.mjs";
import { HISTORY, SOURCE, fingerprint, templatesOf } from "./setup/apply-templates.mjs";

// This repo runs its own kit. Its commands and the "How work is done here" section of
// CLAUDE.md are byte-for-byte copies of the kit's templates, so the repo can't drift
// onto an older process than the one /setup installs elsewhere (2026-12-21: four
// commands had drifted by 5 to 52 lines). To change one, change the kit's template and
// copy it over.
const root = fileURLToPath(new URL("..", import.meta.url));
const templates = join(root, "kit", "setup", "templates");
const read = (...p: string[]) => readFileSync(join(...p), "utf8").replace(/\r\n/g, "\n");

describe("the repo runs the kit's own copies", () => {
  it.each(COMMANDS)("/%s matches kit/setup/templates/skills", (name) => {
    const kitDir = join(templates, "skills", name);
    const repoDir = join(root, ".claude", "skills", name);
    const files = readdirSync(kitDir).sort();
    expect(readdirSync(repoDir).sort()).toEqual(files);
    for (const f of files) expect(read(repoDir, f), `${name}/${f}`).toBe(read(kitDir, f));
  });

  it.each(["builder", "reviewer", "tester", "attacker", "plan-checker"])("the runner's %s role file matches kit/setup/templates/agents", (role) => {
    expect(read(root, ".claude", "agents", `operatari-${role}.md`)).toBe(read(templates, "agents", `${role}.md`));
  });

  it("every template is in template-history.json, so a later kit can replace it", () => {
    const history = JSON.parse(readFileSync(HISTORY, "utf8")) as Record<string, string[]>;
    const missing = templatesOf(SOURCE)
      .filter(([name, rel]) => !history[name]?.includes(fingerprint(rel, read(templates, name))))
      .map(([name]) => name);
    expect(missing, "run: node kit/template-history.mjs").toEqual([]);
  });

  // A repo set up between two versions holds the one in the middle. CI's clone may be shallow.
  const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: root, encoding: "utf8" }).trim() === "true";
  it.skipIf(shallow)("and so is every version this branch ever had", () => {
    const history = JSON.parse(readFileSync(HISTORY, "utf8")) as Record<string, string[]>;
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    const missing = templatesOf(SOURCE).flatMap(([name = "", rel = ""]) => {
      const path = `kit/setup/templates/${name}`;
      const commits = git("log", "--format=%h", "--diff-filter=AM", "--", path).split("\n").filter(Boolean);
      return commits.filter((c) => !history[name]?.includes(fingerprint(rel, git("show", `${c}:${path}`)))).map((c) => `${name} at ${c}`);
    });
    expect(missing, "run: node kit/template-history.mjs --from-git").toEqual([]);
  });

  it("the guard hook matches kit/setup/templates/hooks", () => {
    expect(read(root, ".claude", "hooks", "guard-commands.mjs")).toBe(read(templates, "hooks", "guard-commands.mjs"));
  });

  it("CLAUDE.md starts with the kit's CLAUDE section, then only this repo's own sections", () => {
    const kit = read(templates, "CLAUDE-section.md");
    const text = read(root, "CLAUDE.md");
    expect(text.slice(0, kit.length)).toBe(kit);
    expect(text.slice(kit.length)).toMatch(/^(\n## [^\n]*\(this repo only\)\n[\s\S]*)?$/);
  });
});
