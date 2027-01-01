import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { run as guard } from "./guards.mjs";
import { look } from "./look.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "look-"));
  dirs.push(dir);
  return dir;
}
function repo(): string {
  const dir = folder();
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-q", "--allow-empty", "-m", "x");
  return dir;
}

describe("look", () => {
  it("names the branch, and asks for the branch flow once", () => {
    const dir = repo();
    expect(look(dir)).toEqual({
      status: "ok",
      lines: ["branch: main; default branch: main", "unsaved files: none", "branch flow: not chosen yet, ask", "set up before: no"],
    });
    writeFileSync(join(dir, "operatari.json"), '{"integration":"main"}');
    expect(look(dir).lines).toContain("branch flow: already chosen (integration: main), don't ask");
    writeFileSync(join(dir, "operatari.json"), '{"integration":"develop","notes":["branch flow not asked yet"]}');
    expect(look(dir).lines).toContain("branch flow: not chosen yet, ask");
  });

  it("stops on a copy full of unsaved files, and says where they are", () => {
    const dir = repo();
    mkdirSync(join(dir, "services", "api"), { recursive: true });
    for (let i = 0; i < 60; i++) writeFileSync(join(dir, "services", "api", `f${i}`), "");
    const { status, lines } = look(dir);
    expect(status).toBe("stop");
    expect(lines.join("\n")).toContain("STOP: 60 unsaved files");
    expect(lines.join("\n")).toContain("services/api (60)");
  });

  it("goes on with a few unsaved files, which are never /setup's to commit", () => {
    const dir = repo();
    writeFileSync(join(dir, "notes.md"), "");
    const { status, lines } = look(dir);
    expect(status).toBe("ok");
    expect(lines[1]).toBe("unsaved files: 1, most in notes.md (1). They are not /setup's: never commit them");
  });

  it("stops on a branch without Operatari when develop has it", () => {
    const dir = repo();
    const git = (...a: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", ...a], { cwd: dir, stdio: "ignore" });
    git("switch", "-q", "-c", "develop");
    writeFileSync(join(dir, "operatari.json"), "{}");
    git("add", "operatari.json");
    git("commit", "-q", "-m", "set up");
    expect(look(dir).status).toBe("ok");
    git("switch", "-q", "main");
    expect(look(dir).status).toBe("stop");
    expect(look(dir).lines.join("\n")).toContain("develop already has Operatari");
  });

  it("says when origin has nothing yet", () => {
    const dir = repo();
    execFileSync("git", ["remote", "add", "origin", "https://example.test/a.git"], { cwd: dir });
    expect(look(dir).lines.join("\n")).toContain("the owner pushes main first");
  });

  it("says so in a folder that is not a repo", () => {
    expect(look(folder()).status).toBe("error");
  });
});

describe("guards", () => {
  const settingsIn = (dir: string) => JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"));

  it("adds the rules to the owner's settings, once, and keeps theirs", () => {
    const dir = folder();
    mkdirSync(join(dir, ".claude"));
    const mine = { model: "opus", permissions: { allow: ["Bash(ls)"], deny: ["Bash(rm *)"] }, hooks: { Stop: [] } };
    writeFileSync(join(dir, ".claude", "settings.json"), JSON.stringify(mine));
    guard(dir);
    const s = settingsIn(dir);
    expect(s).toMatchObject({ model: "opus", hooks: { Stop: [] }, permissions: { allow: ["Bash(ls)"] } });
    expect(s.permissions.deny).toEqual(["Bash(rm *)", "Bash(gh pr merge *)", "Bash(gh pr ready *)"]);
    expect(s.hooks.PreToolUse).toHaveLength(1);
    expect(guard(dir).lines[0]).toContain("already has");
    expect(settingsIn(dir)).toEqual(s);
  });

  it("leaves a settings file it can't read", () => {
    const dir = folder();
    mkdirSync(join(dir, ".claude"));
    writeFileSync(join(dir, ".claude", "settings.json"), "{ // mine");
    expect(guard(dir).status).toBe("error");
    expect(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).toBe("{ // mine");
  });
});
