import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { applyTemplates, fingerprint, SECTION, shippedBefore, SOURCE } from "./apply-templates.mjs";
import { run as writeCd } from "./cd-template.mjs";
import { run as writeCi } from "./ci-template.mjs";
import { describe as inWords, drift } from "./drift.mjs";
import { run as writeGuards } from "./guards.mjs";
import { run as writeSettings } from "./operatari-json.mjs";
import { setupLines } from "./templates/skills/plan/plan.mjs";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

type Files = Record<string, string>;
const add = (dir: string, files: Files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync("git", ["add", "-A"], { cwd: dir, stdio: "ignore" });
};
const NODE: Files = {
  "package.json": JSON.stringify({ scripts: { lint: "eslint .", typecheck: "tsc", test: "vitest" }, devDependencies: { vitest: "3" } }),
  "pnpm-lock.yaml": "",
  "src/app.ts": "export {};\n",
};

/** A repo as `/setup` leaves it, then what the project grew since. */
function project(grown: Files = {}, start: Files = NODE) {
  const dir = mkdtempSync(join(tmpdir(), "drift-"));
  dirs.push(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  add(dir, start);
  applyTemplates({ repo: dir, target: join(dir, "none") });
  writeGuards(dir);
  writeSettings(dir);
  writeCi(dir);
  add(dir, { "CLAUDE.md": readFileSync(join(SOURCE, "templates/CLAUDE-section.md"), "utf8") });
  add(dir, grown);
  return dir;
}
const at = (dir: string) => drift(dir, { target: join(dir, "none") }) as { status: string; found: { part: string; ids: string[]; globs?: string[]; say: string }[] };
const ids = (dir: string) => at(dir).found.flatMap((f) => f.ids);
const CARGO: Files = { "src-tauri/Cargo.toml": "[package]\nname = 'a'\n", "src-tauri/src/main.rs": "fn main() {}\n" };

describe("what no longer fits the code", () => {
  it("says nothing right after a setup, in one language or in two", () => {
    expect(at(project()).found).toEqual([]);
    expect(at(project({}, { ...NODE, ...CARGO, "src/sign-in/page.tsx": "", "src/billing/plan.ts": "" })).found).toEqual([]);
  });

  it("finds a language added later, for the cards and for GitHub", () => {
    const { found } = at(project(CARGO));
    expect(found.map((f) => [f.part, f.say])).toEqual([
      ["ci", "No card checks the Rust code in src-tauri (lint, tests)"],
      ["ci", "On a pull request, GitHub doesn't check the Rust code in src-tauri (lint, tests, package scan)"],
    ]);
  });

  it("finds a check the project has only now, and one that is gone", () => {
    const bare = { "package.json": "{}", "package-lock.json": "{}", "src/app.ts": "" };
    const dir = project({ "package.json": JSON.stringify({ scripts: { test: "jest" } }) }, bare);
    expect(at(dir).found[0]?.say).toBe("The project has a command for tests now, and cards don't run it");
    const lost = project({ "package.json": JSON.stringify({ scripts: { test: "jest" } }) }, {
      ...bare,
      "package.json": JSON.stringify({ scripts: { test: "jest", lint: "eslint ." } }),
    });
    expect(at(lost).found.map((f) => f.say)).toContain('Cards are checked with the "lint" script, and package.json has none, so every card would fail');
  });

  it("finds a folder that is checked and no longer there", () => {
    const dir = project({}, { ...NODE, ...CARGO });
    rmSync(join(dir, "src-tauri"), { recursive: true });
    add(dir, {});
    expect(ids(dir)).toEqual(["gone:lint (Rust, src-tauri)", "gone:tests (Rust, src-tauri)"]);
  });

  it("finds code nothing knows how to check", () => {
    const zig = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`engine/${n}.zig`, ""]));
    expect(at(project(zig)).found[0]?.say).toBe("Nothing checks the Zig code (5 files, such as engine/1.zig)");
  });

  it("has a card check what GitHub checks, and not with a script that rewrites files", () => {
    const more = (format: string) => ({ "package.json": JSON.stringify({ scripts: { lint: "a", typecheck: "b", test: "vitest", format, knip: "knip" }, devDependencies: { vitest: "3" } }) });
    expect(at(project(more("prettier --check ."))).found.map((f) => f.say)).toEqual([
      "The project can check format, knip, and cards don't",
      "On a pull request, GitHub's checks leave out: format, knip",
    ]);
    expect(at(project(more("prettier --write ."))).found[0]?.say).toContain("check knip, and");
    expect(at(project({}, { ...NODE, ...more("prettier --check .") })).found).toEqual([]);
  });

  it("doesn't take the kit's own draft for the project's CI, and says when GitHub runs it", () => {
    const dir = project({ ...CARGO, ".github/ci.kit.yml": "on: pull_request\nrun: cargo clippy, cargo test, cargo audit\n" });
    const gap = "ci:Rust, src-tauri";
    expect(ids(dir)).toEqual(["checks:Rust, src-tauri", gap]);
    add(dir, { ".github/workflows/ci.kit.yml": "on: pull_request\nrun: cargo clippy, cargo test, cargo audit\n" });
    expect(ids(dir)).toEqual(["checks:Rust, src-tauri", gap, "ci:draft"]);
  });

  it("says when cards merge into a branch whose pushes GitHub doesn't check", () => {
    const integration = (dir: string, branch: string) => {
      const file = join(dir, "operatari.json");
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), integration: branch }));
    };
    const dir = project();
    integration(dir, "installed-app");
    expect(ids(dir)).toEqual(["ci:push:installed-app"]);
    rmSync(join(dir, ".github/workflows/ci.yml"));
    writeCi(dir);
    expect(ids(dir)).toEqual([]);
    integration(dir, "app");
    expect(ids(dir)).toEqual(["ci:push:app"]);
    const ci = join(dir, ".github/workflows/ci.yml");
    writeFileSync(ci, readFileSync(ci, "utf8").replace(/\r?\n/g, "\r\n"));
    expect(ids(dir)).toEqual(["ci:push:app"]);
  });

  it("says when GitHub checks nothing at all", () => {
    const dir = project();
    rmSync(join(dir, ".github/workflows/ci.yml"));
    expect(ids(dir)).toEqual(["ci:none"]);
  });
});

describe("files that look sensitive and no pattern covers", () => {
  const found = (...files: string[]) => at(project(Object.fromEntries(files.map((f) => [f, ""])))).found;

  it("groups them, with a pattern for each that matches it", () => {
    const [f] = found("src/server/invoices.ts", "src/app/(shop)/subscriptions/[id]/page.tsx");
    expect(f?.part).toBe("security");
    expect(f?.say).toMatch(/^These look like money,/);
    expect(f?.globs).toEqual(["src/app/*/subscriptions/**", "src/server/invoices.ts"]);
    expect(f?.ids).toEqual(["sensitive:src/app/(shop)/subscriptions/[id]/page.tsx", "sensitive:src/server/invoices.ts"]);
  });

  it.each([
    ["src/styles/tokens.ts"],
    ["src/author.ts"],
    ["src/payload.ts"],
    ["src/money/invoice-rows.tsx"],
    ["src/server/invoices.test.ts"],
    ["e2e/login-flow.ts"],
    ["docs/billing-notes.md"],
    ["src/billing/plan.ts"],
    ["src/app/sign-in/page.tsx"],
  ])("says nothing about %s", (file) => {
    expect(found(file)).toEqual([]);
  });

  it("asks about a file added to a folder whose files were left", () => {
    const dir = project({ "src/join/session/view.tsx": "" });
    writeSettings(dir, { options: { leave: ids(dir) } });
    expect(at(dir).found).toEqual([]);
    add(dir, { "src/join/session/who-may-see.ts": "" });
    expect(ids(dir)).toEqual(["sensitive:src/join/session/who-may-see.ts"]);
  });

  it("doesn't ask again about what the owner left, and does about a new one", () => {
    const dir = project({ "src/music/session.ts": "" });
    expect(ids(dir)).toEqual(["sensitive:src/music/session.ts"]);
    writeSettings(dir, { options: { leave: ids(dir) } });
    expect(at(dir).found).toEqual([]);
    add(dir, { "src/music/refund.ts": "" });
    expect(ids(dir)).toEqual(["sensitive:src/music/refund.ts"]);
    writeSettings(dir, { options: { riskPaths: ["src/music/refund.ts"] } });
    expect(at(dir).found).toEqual([]);
  });
});

describe("the kit's own files", () => {
  it("says what of the guard is missing, not that all of it is", () => {
    const dir = project();
    const file = join(dir, ".claude/settings.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), hooks: {} }));
    expect(at(dir).found[0]?.say).toMatch(/Missing: the guard hook$/);
  });

  it("names the guard when it is off, and a file that is missing, and writes neither", () => {
    const dir = project();
    writeFileSync(join(dir, ".claude/settings.json"), "{}");
    rmSync(join(dir, ".claude/hooks/guard-commands.mjs"));
    expect(ids(dir)).toEqual(["rules:guards", "rules:missing"]);
    expect(existsSync(join(dir, ".claude/hooks/guard-commands.mjs"))).toBe(false);
  });

  it("leaves a file the owner edited alone, and writes no copy beside it", () => {
    const dir = project();
    writeFileSync(join(dir, ".claude/agents/operatari-builder.md"), "mine");
    expect(at(dir).found).toEqual([]);
    expect(existsSync(join(dir, ".claude/agents/operatari-builder.kit.md"))).toBe(false);
  });

  it("names the copies that wait beside the owner's files", () => {
    const dir = project();
    writeFileSync(join(dir, ".claude/agents/operatari-builder.kit.md"), "newer");
    expect(ids(dir)).toEqual(["kit-copy:.claude/agents/operatari-builder.kit.md"]);
  });

  it("knows an older CLAUDE.md section, and leaves one the owner changed", () => {
    const now = readFileSync(join(SOURCE, "templates/CLAUDE-section.md"), "utf8");
    const before = shippedBefore();
    const old = now.replace("2. **Stay with the card.**", "2. **Edit only the card.**");
    expect(old).not.toBe(now);
    const dir = project({ "CLAUDE.md": `# App\n\n${old}\n## Ours\n\nMore.\n` });
    expect(at(dir).found).toEqual([]);
    const history = { ...before, [SECTION]: [fingerprint("CLAUDE.md", old)] };
    expect(drift(dir, { target: join(dir, "none"), history }).found.flatMap((f: { ids: string[] }) => f.ids)).toEqual(["rules:section-old"]);
  });
});

describe("what waits for its stage", () => {
  it("offers deploying once the checklist says the project is there", () => {
    const grown = { Dockerfile: "FROM node", "CHECKLIST.md": "Stage: Building — decided by x\n" };
    const dir = project(grown);
    expect(at(dir).found).toEqual([]);
    add(dir, { "CHECKLIST.md": "Stage: Hardening — decided by x\n" });
    expect(ids(dir)).toEqual(["deploy:workflow", "deploy:stranger"]);
    writeCd(dir);
    add(dir, { "stranger.json": '{\n  "// records": "Replace every <...>",\n  "records": ["<an address>"]\n}\n' });
    expect(ids(dir)).toEqual(["deploy:todo", "deploy:stranger-blanks"]);
    add(dir, { ".github/workflows/cd.yml": "run: fly deploy\n", "stranger.json": '{ "url": "http://localhost:3000" }' });
    expect(ids(dir)).toEqual([]);
  });

  it("asks an app people install for a workflow that builds it, not for a server", () => {
    const dir = project({ "CHECKLIST.md": "Stage: Hardening\n", "electron-builder.yml": "" });
    expect(ids(dir)).toEqual(["deploy:installers"]);
    add(dir, { ".github/workflows/release.yml": "run: pnpm exec electron-builder\n" });
    expect(ids(dir)).toEqual([]);
  });
});

describe("how it is asked", () => {
  const script = fileURLToPath(new URL("./drift.mjs", import.meta.url));
  const cli = (dir: string, ...args: string[]) =>
    spawnSync(process.execPath, [script, dir, ...args], { encoding: "utf8", env: { ...process.env, OPERATARI_KIT_TARGET: join(dir, "none") } });

  it("names the /setup part to run, and exits 1 only when something is out of date", () => {
    const dir = project(CARGO);
    expect(cli(dir).stdout).toContain("To fix: /setup ci.");
    expect(cli(dir).status).toBe(1);
    expect(JSON.parse(cli(dir, "--json").stdout).found).toHaveLength(2);
    expect(cli(project()).status).toBe(0);
  });

  it("says a repo isn't set up, and that operatari.json can't be read", () => {
    const dir = mkdtempSync(join(tmpdir(), "drift-"));
    dirs.push(dir);
    expect(inWords(at(dir))).toEqual(["This project isn't set up for Operatari: no operatari.json"]);
    writeFileSync(join(dir, "operatari.json"), "{");
    expect(cli(dir).status).toBe(2);
  });

  it("/plan finds it where this machine has /setup, and says when it has none", () => {
    const dir = project(CARGO);
    const home = join(dir, "home");
    expect(setupLines(dir, { OPERATARI_KIT_TARGET: home })).toMatch(/^Not compared: this machine has no \/setup/);
    mkdirSync(join(home, "skills/setup"), { recursive: true });
    writeFileSync(join(home, "skills/setup/drift.mjs"), `await import(${JSON.stringify(new URL("./drift.mjs", import.meta.url).href)}); console.log("compared", process.argv[2] === ${JSON.stringify(dir)});`);
    expect(setupLines(dir, { OPERATARI_KIT_TARGET: home })).toBe("compared true");
  });

  it("every part /setup names is one the comparison can send to, and is explained", () => {
    const skill = readFileSync(join(SOURCE, "SKILL.md"), "utf8");
    for (const part of ["check", "ci", "rules", "security", "deploy"]) expect(skill).toContain(`| \`/setup ${part}\` |`);
  });
});
