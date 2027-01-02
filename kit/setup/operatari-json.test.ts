import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { format } from "prettier";
import { afterEach, describe, expect, it } from "vitest";

import {
  BUDGET_LEVELS,
  FORMAT_VERSION,
  GENERATIONS,
  KIT_VERSION,
  currentDefaults,
} from "./operatari-defaults.mjs";
import { checkConfig, mergeConfig, run, parseOptions } from "./operatari-json.mjs";

const script = fileURLToPath(new URL("./operatari-json.mjs", import.meta.url));
const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const repo = (config?: unknown): string => {
  const dir = mkdtempSync(join(tmpdir(), "operatari-json-"));
  dirs.push(dir);
  if (config !== undefined)
    writeFileSync(
      join(dir, "operatari.json"),
      typeof config === "string" ? config : JSON.stringify(config, null, 2),
    );
  return dir;
};
const fileOf = (dir: string) =>
  JSON.parse(readFileSync(join(dir, "operatari.json"), "utf8"));

/** Every path a re-run compares as one value, as section 3's doc must name it. */
const unitPaths = (obj: Record<string, unknown>, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    const object =
      typeof value === "object" && value !== null && !Array.isArray(value);
    return object && !/^models\.roles\./.test(path)
      ? unitPaths(value as Record<string, unknown>, path)
      : [path];
  });

describe("the file's layout", () => {
  it("is what prettier writes, so the repo's own format check passes", async () => {
    const dir = repo();
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { lint: "x", format: "prettier --check ." } }));
    const options = { command: ['tests=pnpm vitest run --changed "a [ b" c'], notes: ["a { b"], leave: ["ci:format", "x".repeat(70)] };
    const config = repo({ commands: { setup: [["a", "b"], ["c", "d"]], also: [] }, x: [["a", "b"]] });
    writeFileSync(join(config, ".prettierrc"), '{ "printWidth": 120 }');
    for (const [at, printWidth] of [[dir, 80], [config, 120]] as const) {
      expect(run(at, { options: { commands: options.command, notes: options.notes, leave: options.leave } }).status).toBe("ok");
      const text = readFileSync(join(at, "operatari.json"), "utf8");
      expect(text).toBe(await format(text, { parser: "json", printWidth, endOfLine: "auto" }));
      expect(JSON.parse(text).notes).toEqual(options.notes);
    }
  });
});

describe("a missing operatari.json", () => {
  it("gets the current defaults, markers first, roles from the default budget", () => {
    const dir = repo();
    const result = run(dir);
    expect(result.status).toBe("ok");
    const config = fileOf(dir);
    expect(Object.keys(config).slice(0, 2)).toEqual(["version", "kit"]);
    expect(config.version).toBe(FORMAT_VERSION);
    expect(config.kit).toBe(KIT_VERSION);
    expect(config).toEqual({
      version: FORMAT_VERSION,
      kit: KIT_VERSION,
      ...currentDefaults(),
    });
    expect(config.models.roles).toEqual(GENERATIONS.at(-1)?.roles.medium);
  });

  it("is left byte for byte on a second run", () => {
    const dir = repo();
    run(dir);
    const first = readFileSync(join(dir, "operatari.json"), "utf8");
    expect(run(dir).lines[0]).toMatch(/unchanged/);
    expect(readFileSync(join(dir, "operatari.json"), "utf8")).toBe(first);
  });
});

describe("a re-run", () => {
  it("keeps values the owner changed and keys the kit doesn't know", () => {
    const mine = mergeConfig(undefined).config;
    mine.reviewBudget.linesPerRun = 800;
    mine.riskPaths.auth = ["src/login/**"];
    mine.models.roles.builder = { model: "opus", effort: "medium" };
    mine.worktrees = { root: "../x.wt" };
    mine.ownerNote = "mine";
    delete mine.ci;
    const { config, report } = mergeConfig(mine);
    expect(config.reviewBudget.linesPerRun).toBe(800);
    expect(config.riskPaths.auth).toEqual(["src/login/**"]);
    expect(config.models.roles.builder).toEqual({ model: "opus", effort: "medium" });
    expect(config.worktrees).toEqual({ root: "../x.wt" });
    expect(config.ownerNote).toBe("mine");
    expect(config.ci).toEqual(currentDefaults().ci);
    expect(report.added).toEqual(["ci"]);
    expect(report.kept.sort()).toEqual(
      ["models.roles.builder", "reviewBudget.linesPerRun", "riskPaths.auth"].sort(),
    );
  });

  it("replaces a default an earlier kit wrote, and only that", () => {
    const old = mergeConfig(undefined).config;
    const changed = structuredClone(old);
    changed.reviewBudget.cardsPerRun = 9;
    const next = structuredClone(GENERATIONS.at(-1)!);
    next.kit = "9.9.9";
    next.values.reviewBudget = { linesPerRun: 2000, cardsPerRun: 7, minutesPerDay: 45 };
    next.roles.medium.builder = { model: "sonnet", effort: "high" };
    GENERATIONS.push(next);
    try {
      const fromOld = mergeConfig(old);
      expect(fromOld.config.reviewBudget).toEqual(next.values.reviewBudget);
      expect(fromOld.config.models.roles.builder).toEqual({ model: "sonnet", effort: "high" });
      expect(fromOld.report.updated.sort()).toEqual(
        ["models.roles.builder", "reviewBudget.cardsPerRun", "reviewBudget.linesPerRun"].sort(),
      );
      const fromChanged = mergeConfig(changed);
      expect(fromChanged.config.reviewBudget.cardsPerRun).toBe(9);
      expect(fromChanged.config.reviewBudget.linesPerRun).toBe(2000);
    } finally {
      GENERATIONS.pop();
    }
  });

  it("moves the default roles to a budget level the owner picked, keeping a role they set", () => {
    const config = mergeConfig(undefined).config;
    config.models.budget = "small";
    config.models.roles.reviewer = { model: "opus", effort: "max" };
    const merged = mergeConfig(config).config;
    expect(merged.models.budget).toBe("small");
    expect(merged.models.roles.planner).toEqual(GENERATIONS.at(-1)?.roles.small.planner);
    expect(merged.models.roles.builder).toEqual(GENERATIONS.at(-1)?.roles.small.builder);
    expect(merged.models.roles.reviewer).toEqual({ model: "opus", effort: "max" });
  });

  it("writes nothing over a file it can't read or a newer format", () => {
    for (const content of ["{ not json", "[1, 2]", JSON.stringify({ version: FORMAT_VERSION + 1 })]) {
      const dir = repo(content);
      expect(run(dir).status).toBe("error");
      expect(readFileSync(join(dir, "operatari.json"), "utf8")).toBe(content);
    }
  });
});

describe("the check", () => {
  it("passes every generation's defaults at every budget level", () => {
    for (const level of BUDGET_LEVELS)
      expect(checkConfig({ version: 1, kit: KIT_VERSION, ...currentDefaults(level) })).toEqual([]);
    for (const gen of GENERATIONS)
      expect(Object.keys(gen.roles).sort()).toEqual([...BUDGET_LEVELS].sort());
    expect(GENERATIONS.at(-1)?.kit).toBe(KIT_VERSION);
  });

  it("names each value the runner couldn't use, and the CLI exits 1 for them", () => {
    const config = mergeConfig(undefined).config;
    config.reviewBudget.linesPerRun = 0;
    config.models.budget = "huge";
    config.models.roles.builder.effort = "lots";
    config.branches.staging = "yes";
    expect(checkConfig(config).map((p) => p.split(":")[0])).toEqual([
      "reviewBudget.linesPerRun",
      "models.budget",
      "models.roles.builder.effort",
      "branches.staging",
    ]);
    const dir = repo(config);
    const cli = spawnSync(process.execPath, [script, dir], { encoding: "utf8" });
    expect(cli.status).toBe(1);
    expect(cli.stdout).toMatch(/problems: reviewBudget\.linesPerRun/);
    expect(cli.stdout).toMatch(/kept yours: .*models\.budget/);
  });
});

describe("deliver and review (refit 4.15, 4.18)", () => {
  it("accepts them absent or with a known value, and names any other value", () => {
    const config = mergeConfig(undefined).config;
    expect(checkConfig(config)).toEqual([]);
    expect(checkConfig({ ...config, deliver: "pr", review: "per-card" })).toEqual([]);
    expect(
      checkConfig({ ...config, deliver: "ship", review: "later" }).map(
        (p) => p.split(":")[0],
      ),
    ).toEqual(["deliver", "review"]);
  });
});

describe("commands.screenshots", () => {
  it("is off until --screenshots sets it, is kept on a re-run, and `off` turns it off", () => {
    const dir = repo();
    run(dir);
    expect(fileOf(dir).commands).toEqual({});
    run(dir, { options: { screenshots: "npm run shots" } });
    run(dir);
    expect(fileOf(dir)).toMatchObject({
      commands: { screenshots: ["npm", "run", "shots"] },
      userOwned: ["commands.screenshots"],
    });
    run(dir, { options: { screenshots: "off" } });
    expect(fileOf(dir).commands).toEqual({ screenshots: [] });
  });

  it("names a value the runner couldn't use", () => {
    const config = { ...currentDefaults(), commands: { screenshots: "npm run shots" } };
    expect(checkConfig(config)).toEqual(["commands.screenshots: a list of strings (empty means off)"]);
    expect(run(repo(), { options: { screenshots: " " } }).status).toBe("error");
  });
});

describe("commands.full", () => {
  it("is set and turned off with --full-check, beside the pictures", () => {
    const dir = repo();
    run(dir, { options: { full: "npm run e2e", screenshots: "npm run shots" } });
    expect(fileOf(dir)).toMatchObject({
      commands: { full: ["npm", "run", "e2e"], screenshots: ["npm", "run", "shots"] },
      userOwned: ["commands.screenshots", "commands.full"],
    });
    run(dir, { options: { full: "off" } });
    expect(fileOf(dir).commands).toMatchObject({ full: [] });
    expect(run(repo(), { options: { full: " " } }).status).toBe("error");
  });

  it("names a value the runner couldn't use", () => {
    const config = { ...currentDefaults(), commands: { full: "npm run e2e" }, fullCheckEvery: 0 };
    expect(checkConfig(config).sort()).toEqual([
      "commands.full: a list of strings (empty means off)",
      "fullCheckEvery: a whole number, 1 to 50",
    ]);
  });
});

describe("budget.cardUsd (refit 4.19)", () => {
  it("is optional, and must be dollars above 0 when set", () => {
    const config = mergeConfig(undefined).config;
    expect(checkConfig({ ...config, budget: { cardUsd: 2.5 } })).toEqual([]);
    expect(checkConfig({ ...config, budget: { cardUsd: 0 } })).toEqual(["budget.cardUsd: a dollar amount above 0"]);
    expect(checkConfig({ ...config, budget: { cardUsd: "2" } })).toEqual(["budget.cardUsd: a dollar amount above 0"]);
  });
});

describe("the CLI", () => {
  it("writes nothing with --dry-run and says what it would do", () => {
    const dir = repo();
    const cli = spawnSync(process.execPath, [script, dir, "--dry-run"], {
      encoding: "utf8",
    });
    expect(cli.status).toBe(0);
    expect(cli.stdout).toMatch(/would be written/);
    expect(existsSync(join(dir, "operatari.json"))).toBe(false);
  });
});

describe("the docs", () => {
  it("name every key /setup writes, and /setup runs the script", () => {
    const doc = read("./operatari-json.md");
    for (const path of ["version", "kit", ...unitPaths(currentDefaults())])
      expect(doc, path).toContain(`\`${path}\``);
    expect(read("./SKILL.md")).toContain("${CLAUDE_SKILL_DIR}/operatari-json.mjs");
  });
});

describe("options (3.12)", () => {
  it("--add-risk-path, --budget and --note are written, recorded as user-owned and kept on re-run", () => {
    const dir = repo();
    const options = { riskPaths: ["src/billing/**"], budget: "lines=400,cards=3", notes: ["pilot repo"] };
    expect(run(dir, { options }).status).toBe("ok");
    const config = fileOf(dir);
    expect(config.riskPaths.custom).toEqual(["src/billing/**"]);
    expect(config.reviewBudget).toMatchObject({ linesPerRun: 400, cardsPerRun: 3, minutesPerDay: 45 });
    expect(config.notes).toEqual(["pilot repo"]);
    expect(config.userOwned).toEqual(["reviewBudget.linesPerRun", "reviewBudget.cardsPerRun", "riskPaths.custom", "notes"]);
    run(dir);
    run(dir, { options: { riskPaths: ["src/billing/**", "src/pay/**"] } });
    const again = fileOf(dir);
    expect(again.reviewBudget.linesPerRun).toBe(400);
    expect(again.riskPaths.custom).toEqual(["src/billing/**", "src/pay/**"]);
  });

  it("keeps an owned budget even when it equals an older kit default", () => {
    const dir = repo({ ...currentDefaults(), version: 1, kit: "0.0.1", userOwned: ["reviewBudget.linesPerRun"] });
    const result = run(dir);
    expect(result.lines.join("\n")).toContain("reviewBudget.linesPerRun");
  });

  it("refuses a bad --budget and writes nothing", () => {
    const dir = repo();
    const result = run(dir, { options: { budget: "lines=0,minutes=x,days=2" } });
    expect(result.status).toBe("error");
    expect(existsSync(join(dir, "operatari.json"))).toBe(false);
  });

  it("the CLI takes repeated options", () => {
    const dir = repo();
    const cli = spawnSync(
      process.execPath,
      [script, dir, "--add-risk-path", "a/**", "--add-risk-path", "b/**", "--budget", "minutes=30"],
      { encoding: "utf8" },
    );
    expect(cli.status).toBe(0);
    expect(fileOf(dir).riskPaths.custom).toEqual(["a/**", "b/**"]);
    expect(fileOf(dir).reviewBudget.minutesPerDay).toBe(30);
  });
});

describe("agentPermissions and commands (3.12)", () => {
  it("are written as defaults and accepted when well formed", () => {
    const dir = repo();
    run(dir);
    expect(fileOf(dir)).toMatchObject({ agentPermissions: { mode: "acceptEdits" }, commands: {} });
    const good = { ...currentDefaults(), commands: { lint: ["pnpm", "run", "lint"] }, agentPermissions: { mode: "acceptEdits", builder: { allowedTools: ["Read"] } } };
    expect(checkConfig(good)).toEqual([]);
  });

  it("flags a bypass mode and a wrong command name", () => {
    const bad = { ...currentDefaults(), agentPermissions: { mode: "bypassPermissions" }, commands: { build: ["x"] } };
    const keys = checkConfig(bad).map((p: string) => p.split(":")[0]);
    expect(keys).toEqual(["agentPermissions.mode", "commands.build"]);
  });

  it("accepts an empty command list (skipped on purpose); rejects non-lists and non-strings", () => {
    const withLint = (lint: unknown) => checkConfig({ ...currentDefaults(), commands: { lint } });
    expect(withLint([])).toEqual([]);
    expect(withLint(["pnpm", "lint"])).toEqual([]);
    expect(withLint("x")).toHaveLength(1);
    expect(withLint([1])).toHaveLength(1);
  });
});

describe("a repo set up as Rachetari", () => {
  const old = () => {
    const dir = repo();
    const third = GENERATIONS.at(-2);
    writeFileSync(
      join(dir, "rachetari.json"),
      JSON.stringify({ version: 1, kit: "0.3.0", ...third?.values, notes: ["mine"] }, null, 2),
    );
    return dir;
  };

  it("renames the settings file and keeps the owner's values", () => {
    const dir = old();
    const { lines } = run(dir);
    expect(lines[0]).toContain("rachetari.json was renamed operatari.json");
    expect(existsSync(join(dir, "rachetari.json"))).toBe(false);
    const now = JSON.parse(readFileSync(join(dir, "operatari.json"), "utf8"));
    expect(now.notes).toEqual(["mine"]);
    expect(now.riskPaths.ciAgentConfig).toContain("operatari.json");
    expect(now.riskPaths.ciAgentConfig).not.toContain("rachetari.json");
  });

  it("changes nothing on a dry run", () => {
    const dir = old();
    expect(run(dir, { dryRun: true }).lines[0]).toContain("would be renamed");
    expect(existsSync(join(dir, "rachetari.json"))).toBe(true);
    expect(existsSync(join(dir, "operatari.json"))).toBe(false);
  });
});

describe("integration, agentEnv, commands.setup and commands.e2e (evaluation change 2)", () => {
  const keys = (extra: Record<string, unknown>) =>
    checkConfig({ ...currentDefaults(), ...extra }).map((p: string) => p.split(":")[0]);

  it("writes integration: develop by default and accepts main for a trunk-based repo", () => {
    const dir = repo();
    run(dir);
    expect(fileOf(dir).integration).toBe("develop");
    expect(keys({ integration: "main" })).toEqual([]);
    expect(keys({ integration: "release/2026" })).toEqual([]);
    expect(keys({ integration: "-x" })).toEqual(["integration"]);
    expect(keys({ integration: "a b" })).toEqual(["integration"]);
    expect(keys({ integration: 3 })).toEqual(["integration"]);
  });

  it("leaves a file alone when only its formatting differs", () => {
    const dir = repo();
    run(dir);
    const file = join(dir, "operatari.json");
    const mine = JSON.stringify(JSON.parse(readFileSync(file, "utf8")), null, 1);
    writeFileSync(file, mine);
    expect(run(dir).lines[0]).toContain("unchanged");
    expect(readFileSync(file, "utf8")).toBe(mine);
  });

  it("keeps an owner's integration branch on a re-run", () => {
    const mine = mergeConfig(undefined).config;
    mine.integration = "main";
    const { config, report } = mergeConfig(mine);
    expect(config.integration).toBe("main");
    expect(report.kept).toContain("integration");
  });

  it("accepts agentEnv.pass as plain names; refuses wildcards, bad shapes and API keys", () => {
    expect(keys({ agentEnv: { pass: ["DATABASE_URL_TEST", "REDIS_URL_TEST"] } })).toEqual([]);
    expect(keys({ agentEnv: { pass: [] } })).toEqual([]);
    expect(keys({ agentEnv: { pass: "DATABASE_URL_TEST" } })).toEqual(["agentEnv.pass"]);
    expect(keys({ agentEnv: ["X"] })).toEqual(["agentEnv.pass"]);
    expect(checkConfig({ ...currentDefaults(), agentEnv: { pass: ["DATABASE_*", "*"] } })).toEqual([
      'agentEnv.pass "DATABASE_*": a variable name (letters, digits and _; no wildcards)',
      'agentEnv.pass "*": a variable name (letters, digits and _; no wildcards)',
    ]);
    expect(keys({ agentEnv: { pass: ["ANTHROPIC_API_KEY"] } })).toEqual(["agentEnv.pass ANTHROPIC_API_KEY"]);
  });

  it("accepts setup as a list of argv lists and e2e as one argv; flags anything else", () => {
    const setup = [["docker", "compose", "up", "-d"], ["pnpm", "db:migrate:test"]];
    expect(keys({ commands: { setup, e2e: ["pnpm", "test:e2e"] } })).toEqual([]);
    expect(keys({ commands: { e2e: [] } })).toEqual([]);
    expect(keys({ commands: { setup: ["docker", "compose", "up"] } })).toEqual(["commands.setup"]);
    expect(keys({ commands: { setup: [[]] } })).toEqual(["commands.setup"]);
    expect(keys({ commands: { e2e: "pnpm test:e2e" } })).toEqual(["commands.e2e"]);
  });
});

describe("a command given as text", () => {
  const also = (text: string) => parseOptions({ also: [text] });

  it("keeps what is in quotes as one word", () => {
    expect(also(`C++ tests in engine=sh -c "g++ *.cpp && ./a.out"`).also).toEqual([
      { name: "C++ tests", dir: "engine", run: ["sh", "-c", "g++ *.cpp && ./a.out"] },
    ]);
    expect(also("go tests in w=go test ./...").also[0]?.run).toEqual(["go", "test", "./..."]);
  });

  it("refuses one that needs a shell, which checks don't have", () => {
    expect(also("x in engine=g++ *.cpp").problems[0]).toContain('"*" needs a shell');
    expect(parseOptions({ commands: ["tests=a && b"] }).problems[0]).toContain('"&&" needs a shell');
  });
});
