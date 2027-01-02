import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { findCheckCommands } from "./check-commands.mjs";
import { run } from "./operatari-json.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const repo = (pkg?: object, ...files: string[]): string => {
  const dir = mkdtempSync(join(tmpdir(), "check-commands-"));
  dirs.push(dir);
  if (pkg) writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  for (const f of files) writeFileSync(join(dir, f), "");
  return dir;
};
const commandsIn = (dir: string) =>
  JSON.parse(readFileSync(join(dir, "operatari.json"), "utf8")).commands;

describe("findCheckCommands", () => {
  it("leaves out what the runner's defaults cover: pnpm scripts and vitest", () => {
    const pkg = {
      scripts: { lint: "eslint .", typecheck: "tsc", test: "vitest" },
      devDependencies: { vitest: "3" },
    };
    expect(findCheckCommands(repo(pkg, "pnpm-lock.yaml"))).toEqual({});
  });

  it("names an npm repo's own scripts, and skips a check it doesn't have", () => {
    const scripts = { "type-check": "tsc", test: "jest" };
    expect(findCheckCommands(repo({ scripts }))).toEqual({
      lint: [],
      typecheck: ["npm", "run", "type-check"],
      tests: ["npm", "run", "test"],
    });
  });

  it("takes the package manager from packageManager, then the lockfile", () => {
    const scripts = { lint: "eslint ." };
    const lint = (dir: string) => findCheckCommands(dir)?.lint?.[0];
    expect(lint(repo({ scripts, packageManager: "yarn@4.1.0" }, "pnpm-lock.yaml"))).toBe("yarn");
    expect(lint(repo({ scripts }, "bun.lock"))).toBe("bun");
  });

  it("uses tsc in a TypeScript repo with no script, and not npm init's test line", () => {
    const pkg = {
      scripts: { test: 'echo "Error: no test specified" && exit 1' },
      devDependencies: { typescript: "5" },
    };
    expect(findCheckCommands(repo(pkg, "tsconfig.json"))).toEqual({
      lint: [],
      typecheck: ["npx", "tsc", "--noEmit"],
      tests: [],
    });
  });

  it("knows nothing about another stack", () => {
    expect(findCheckCommands(repo())).toBeUndefined();
  });
});

describe("operatari.json commands", () => {
  const npm = { scripts: { lint: "eslint .", test: "jest" } };

  it("are filled in when the file names none, and never over the owner's", () => {
    const dir = repo(npm);
    expect(run(dir).lines).toContain("check typecheck: none found, skipped");
    const found = { lint: ["npm", "run", "lint"], typecheck: [], tests: ["npm", "run", "test"] };
    expect(commandsIn(dir)).toEqual(found);
    expect(run(dir).lines[0]).toContain("unchanged");

    const mine = repo(npm);
    writeFileSync(join(mine, "operatari.json"), '{"version":1,"commands":{"lint":["make","lint"]}}');
    run(mine);
    expect(commandsIn(mine)).toEqual({ lint: ["make", "lint"] });
  });

  it("come on once the repo has the check, and stay off only when someone turned them off", () => {
    const dir = repo({ scripts: {} });
    run(dir);
    expect(commandsIn(dir)).toEqual({ lint: [], typecheck: [], tests: [] });
    run(dir, { options: { commands: ["lint=off"] } });
    writeFileSync(join(dir, "package.json"), JSON.stringify(npm));
    const { lines } = run(dir);
    expect(commandsIn(dir)).toEqual({ lint: [], typecheck: [], tests: ["npm", "run", "test"] });
    expect(lines).toContain("check lint is turned off, and this repo has one now: turn it on with --command");
  });

  it("say so when nothing was found, and take --command", () => {
    const dir = repo();
    expect(run(dir).lines).toContain("checks: none found; set each with --command");
    const commands = ["tests=uv run pytest", "lint=off"];
    expect(run(dir, { options: { commands } }).lines).toContain("check tests: uv run pytest");
    expect(commandsIn(dir)).toEqual({ tests: ["uv", "run", "pytest"], lint: [] });
    expect(run(dir, { options: { commands: ["build=make"] } }).status).toBe("error");
  });
});

describe("a repo with more than one language", () => {
  const app = () => {
    const dir = repo({ scripts: { lint: "eslint .", test: "jest" } });
    mkdirSync(join(dir, "src-tauri"));
    writeFileSync(join(dir, "src-tauri", "Cargo.toml"), "");
    return dir;
  };
  const rust = (id: string, ...run: string[]) => ({ name: `${id} (Rust, src-tauri)`, dir: "src-tauri", run });
  const clippy = rust("lint", "cargo", "clippy", "--all-targets", "--", "-D", "warnings");

  it("gets the checks of every part, and the other parts run in their own folder", () => {
    const dir = app();
    const { lines } = run(dir);
    expect(commandsIn(dir).lint).toEqual(["npm", "run", "lint"]);
    expect(commandsIn(dir).also).toEqual([clippy, rust("tests", "cargo", "test")]);
    expect(lines).toContain("check tests (Rust, src-tauri): cargo test (run in src-tauri)");
    expect(lines.join("\n")).not.toMatch(/^NO /m);
    expect(run(dir).lines[0]).toContain("unchanged");
  });

  it("gains a part added later, and keeps one turned off", () => {
    const dir = repo({ scripts: { lint: "eslint .", test: "jest" } });
    run(dir);
    expect(commandsIn(dir).also).toBeUndefined();
    mkdirSync(join(dir, "api"));
    writeFileSync(join(dir, "api", "go.mod"), "");
    run(dir);
    expect(commandsIn(dir).also.map((a: { name: string }) => a.name)).toEqual(["lint (Go, api)", "tests (Go, api)"]);
    run(dir, { options: { also: ["tests (Go, api)=off"] } });
    run(dir);
    expect(commandsIn(dir).also[1]).toEqual({ name: "tests (Go, api)", dir: "api", run: [] });
  });

  it("checks a repo that isn't Node by its own tools, packages first", () => {
    const dir = repo();
    writeFileSync(join(dir, "mix.exs"), "");
    run(dir);
    expect(commandsIn(dir)).toEqual({
      setup: [["mix", "deps.get"]],
      lint: ["mix", "format", "--check-formatted"],
      typecheck: ["mix", "compile", "--warnings-as-errors"],
      tests: ["mix", "test"],
    });
  });

  it("says what has no checks until someone gives the command", () => {
    const dir = repo();
    mkdirSync(join(dir, "engine"));
    for (const n of [1, 2, 3, 4, 5]) writeFileSync(join(dir, "engine", `f${n}.zig`), "");
    for (const args of [["init", "-q"], ["add", "-A"]]) execFileSync("git", args, { cwd: dir });
    expect(run(dir).lines.join("\n")).toContain("NO CHECKS for Zig (5 files, such as engine/f1.zig)");
    const { lines } = run(dir, { options: { also: ["Zig tests in engine=zig build test"] } });
    expect(commandsIn(dir).also).toEqual([{ name: "Zig tests", dir: "engine", run: ["zig", "build", "test"] }]);
    expect(lines.join("\n")).not.toContain("NO CHECKS");
  });

  it("refuses a folder outside the repo", () => {
    expect(run(repo(), { options: { also: ["x in ../y=make"] } }).status).toBe("problems");
  });
});
