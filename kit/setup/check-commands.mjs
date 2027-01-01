// Finds the commands the runner checks a card with (operatari.json `commands`): the ones of
// the repo's main language, and `also`, the ones of every other part. The runner's own
// defaults are pnpm scripts and vitest, so without these another repo has every card held.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { findStacks, unknownLanguages } from "./stacks.mjs";

const LOCKFILES = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
];
const TYPECHECK_SCRIPTS = ["typecheck", "type-check", "check-types", "tsc"];
/** What `npm init` writes when there are no tests. */
const NO_TESTS = /no test specified/;

function packageManager(dir, pkg) {
  const named = /^(npm|pnpm|yarn|bun)@/.exec(pkg.packageManager ?? "")?.[1];
  return named ?? LOCKFILES.find(([file]) => existsSync(join(dir, file)))?.[1] ?? "npm";
}

/**
 * `{ lint, typecheck, tests }` as argv lists, `[]` for a check the repo doesn't have, and
 * without the ones the runner's default already covers. Undefined when package.json is
 * missing or can't be read.
 */
function nodeCommands(dir) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
  const scripts = pkg?.scripts ?? {};
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const pm = packageManager(dir, pkg ?? {});
  const script = (name) => (scripts[name] ? [pm, "run", name] : undefined);

  const commands = {};
  if (pm !== "pnpm" || !scripts.lint) commands.lint = script("lint") ?? [];
  if (pm !== "pnpm" || !scripts.typecheck) {
    const named = TYPECHECK_SCRIPTS.find((name) => scripts[name]);
    const tsc = deps.typescript && existsSync(join(dir, "tsconfig.json"));
    commands.typecheck = named ? script(named) : tsc ? ["npx", "tsc", "--noEmit"] : [];
  }
  if (pm !== "pnpm" || !deps.vitest)
    commands.tests = NO_TESTS.test(scripts.test ?? "") ? [] : (script("test") ?? []);
  return commands;
}

const CHECKS = ["lint", "typecheck", "tests"];
/** The runner's defaults, as a part of a repo that isn't its root has to spell them out. */
const PNPM = { lint: ["pnpm", "run", "lint"], typecheck: ["pnpm", "run", "typecheck"], tests: ["pnpm", "run", "test"] };

const commandsOf = (dir, { path, commands }) => commands ?? { ...PNPM, ...nodeCommands(join(dir, path)) };

/** A part's check as `commands.also` names it. */
export const checkName = (id, { stack, path }) => `${id} (${path ? `${stack}, ${path}` : stack})`;

/**
 * `{ lint, typecheck, tests, setup? }` for the stack in the repo's root, and `also` for the
 * rest: `{ name, dir, run }`, run in `dir` when a card changes something in it. The root's
 * three are `[]` when only folders hold code. Undefined when no stack was found.
 */
export function findCheckCommands(dir) {
  const stacks = findStacks(dir);
  if (stacks.length === 0) return undefined;
  const main = stacks[0].path === "" ? stacks[0] : undefined;
  const own = main && (main.commands ?? nodeCommands(dir) ?? {});
  const named = (main && !main.commands) ? own : Object.fromEntries(CHECKS.map((id) => [id, own?.[id] ?? []]));
  const also = stacks
    .filter((s) => s !== main)
    .flatMap((s) => {
      const commands = commandsOf(dir, s);
      return ["install", ...CHECKS]
        .filter((id) => commands[id]?.length)
        .map((id) => ({ name: checkName(id, s), dir: s.path || ".", run: commands[id] }));
    });
  return { ...named, ...(own?.install ? { setup: [own.install] } : {}), ...(also.length ? { also } : {}) };
}

/** What nothing checks: a part with no test command, and a language with no commands at all. */
export function uncovered(dir, commands) {
  const stacks = findStacks(dir);
  const names = (commands?.also ?? []).filter((a) => a.run?.length).map((a) => a.name.toLowerCase());
  const isNamed = (text) => names.some((n) => n.includes(text.toLowerCase()));
  const inRoot = (s) => s === stacks[0] && s.path === "";
  const untested = stacks
    .filter((s) => (inRoot(s) ? commands?.tests?.length === 0 : !commandsOf(dir, s).tests?.length && !isNamed(s.path || s.stack)))
    .map((s) => `NO TESTS found for the ${s.stack} code in ${s.path || "the root"} (${s.manifest})`);
  const byHand = !stacks.some((s) => s.path === "") && commands?.tests?.length > 0;
  const unknown = byHand ? [] : unknownLanguages(dir, stacks).filter((l) => !isNamed(l.language));
  return [
    ...untested,
    ...unknown.map((l) => `NO CHECKS for ${l.language} (${l.files} files, such as ${l.such}): set them with --also "${l.language} tests in <folder>=<command>"`),
  ];
}

/** One line per check for /setup's report. */
export function describeCommands(commands) {
  const defaults = { lint: "pnpm lint", typecheck: "pnpm typecheck", tests: "pnpm vitest run --changed" };
  const shown = (argv) => (argv.length ? argv.join(" ") : "none found, skipped");
  return [
    ...(commands?.setup?.length ? [`before the checks: ${commands.setup.map((s) => s.join(" ")).join("; then ")}`] : []),
    ...CHECKS.map((id) => `check ${id}: ${commands?.[id] === undefined ? defaults[id] : shown(commands[id])}`),
    ...(Array.isArray(commands?.also) ? commands.also : []).map((a) => `check ${a.name}: ${a.run.length ? `${a.run.join(" ")} (run in ${a.dir})` : "turned off"}`),
  ];
}
