import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { withSharedBuilds } from "../preflight/shared-builds.js";
import { describeChecks, runChecks } from "./checks.js";
import { fakeGit, fakeProc, ok } from "./fakes.js";
import { checkRules } from "./permissions.js";
import { planSpawn } from "./process.js";
import type { CheckCommands } from "./types.js";

// operatari.json `commands.also`: a repo with more than one language is checked whole.
const RUST = {
  name: "tests (Rust, src-tauri)",
  dir: "src-tauri",
  run: ["cargo", "test"],
};

async function check(
  changed: string | undefined,
  commands: Partial<CheckCommands> = { also: [RUST] },
  failing = "",
) {
  const { git } = fakeGit([
    [
      (a) => a[0] === "diff",
      changed === undefined
        ? { code: 1, stdout: "", stderr: "no base", timedOut: false }
        : ok(changed),
    ],
  ]);
  const { proc, specs } = fakeProc((s) =>
    s.bin === failing ? { code: 1, stdout: "FAIL" } : {},
  );
  const report = await runChecks(
    { git, proc, env: {} },
    {
      cwd: "/w",
      base: "develop",
      filesInScope: ["src/", "src-tauri/"],
      riskPaths: {},
      commands,
      platform: "linux",
      timeoutMs: 1000,
    },
  );
  return { report, rust: specs.filter((s) => s.bin === "cargo") };
}

describe("the checks of a repo's other parts", () => {
  it("run in the part's own folder when the card changed something in it", async () => {
    const { rust, report } = await check("M\tsrc-tauri/src/db.rs");
    expect(rust.map((s) => [s.args.join(" "), s.cwd])).toEqual([
      ["test", join("/w", "src-tauri")],
    ]);
    expect(report.runs.map((r) => r.id)).toContain(RUST.name);
    expect(report.ok).toBe(true);
  });

  it("are left out when the card changed nothing there, and not when that's unknown", async () => {
    expect((await check("M\tsrc/a.ts")).rust).toEqual([]);
    expect((await check("M\tsrc-tauri-notes/a.md")).rust).toEqual([]);
    // Both halves are built from it.
    expect((await check("A\tmigrations/2.sql")).rust).toHaveLength(1);
    expect((await check(undefined)).rust).toHaveLength(1);
    expect((await check("R100\tsrc-tauri/a.rs\tsrc/a.rs")).rust).toHaveLength(
      1,
    );
  });

  it("fail the card, and a check turned off does not run", async () => {
    const { report } = await check("M\tsrc-tauri/a.rs", undefined, "cargo");
    expect(report.ok).toBe(false);
    expect(report.runs.find((r) => r.id === RUST.name)?.tail).toBe("FAIL");
    const off = { also: [{ ...RUST, run: [] }] };
    expect((await check("M\tsrc-tauri/a.rs", off)).rust).toEqual([]);
  });

  it("are in the agents' brief, and the agents may run them", () => {
    expect(describeChecks("linux", { also: [RUST] })).toContain(
      "tests (Rust, src-tauri): cargo test (run it in src-tauri, when you changed something there)",
    );
    expect(checkRules({ also: [RUST] })).toEqual(["Bash(cargo test:*)"]);
  });
});

describe("affected tests", () => {
  const vitest = ["pnpm", "vitest", "run", "--changed", "develop", "--silent"];
  async function tests(changed: string, said: string, all = "") {
    const { git } = fakeGit([[(a) => a[0] === "diff", ok(changed)]]);
    const { proc, specs } = fakeProc((s) =>
      s.args.includes("--changed")
        ? { stdout: said }
        : { code: all ? 1 : 0, stdout: all },
    );
    const report = await runChecks(
      { git, proc, env: {} },
      {
        cwd: "/w",
        base: "develop",
        filesInScope: ["extension/", "docs/"],
        riskPaths: {},
        commands: { lint: [], typecheck: [], tests: vitest },
        platform: "linux",
        timeoutMs: 1000,
      },
    );
    return { report, ran: specs.map((s) => s.args.join(" ")) };
  }
  const NONE = "No affected test files found, exiting with code 0";

  it("none for a change to code means every test runs, and can fail the card", async () => {
    const { report, ran } = await tests(
      "M\textension/panel.js",
      NONE,
      "FAIL panel",
    );
    expect(ran).toEqual([
      "vitest run --changed develop --silent",
      "vitest run --silent",
    ]);
    expect(report.ok).toBe(false);
  });

  it("are enough when there are some, or when only words changed", async () => {
    const some = await tests("M\textension/panel.js", "2 passed");
    expect(some.ran).toHaveLength(1);
    expect((await tests("M\tdocs/a.md", NONE)).ran).toHaveLength(1);
  });
});

describe("withSharedBuilds", () => {
  it("gives a repo with Rust one build folder, unless the owner has one", () => {
    const rust = { repoPath: "/r", config: { commands: { also: [RUST] } } };
    const dir = withSharedBuilds({}, rust);
    expect(dir["CARGO_TARGET_DIR"]).toBe(
      join("/r", ".operatari", "cargo-target"),
    );
    const mine = { CARGO_TARGET_DIR: "/mine" };
    expect(withSharedBuilds(mine, rust)).toBe(mine);
    expect(withSharedBuilds({}, { repoPath: "/r", config: {} })).toEqual({});
  });
});

describe("tools of other languages on Windows", () => {
  it("start by their Windows script, and by their own name elsewhere", () => {
    const plan = (platform: string) =>
      planSpawn("./gradlew", ["check"], platform, "node", () => false);
    expect(plan("win32").args.join(" ")).toContain('"gradlew.bat" check');
    expect(plan("linux").bin).toBe("./gradlew");
  });
});
