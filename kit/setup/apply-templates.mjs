#!/usr/bin/env node
// Puts the kit's whole-file templates in a repo: what is missing is written, what is the
// same is left, an older version of the kit's own file is replaced, and a file the owner
// edited gets the kit's version beside it as `<name>.kit.<ext>`. A command's files go together:
// with one of them edited, none is replaced. Part of the installed skill, so /setup runs it on any machine, with
// or without the Operatari checkout. `kit/install.mjs --apply` is the same thing.
// Usage: node apply-templates.mjs [<repo dir>] [--target <dir>] [--dry-run]
//   --dry-run        write nothing, and say what would be written
//   --target <dir>   where this machine's commands are (default ~/.claude)
// Exit: 0 done; 2 bad arguments.
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { detectEol, withEol } from "./eol.mjs";
import { PLAN_COMMAND, withoutModel } from "./planner-model.mjs";

export const STAMP = ".kit-version";
export const SOURCE = fileURLToPath(new URL(".", import.meta.url));
// Templates that are whole files in a repo (the others are sections of a file), as
// [template name, path in the repo, opt-in marker]. The card template lives at
// cards/TEMPLATE.md, as /setup (SKILL.md) and smoke.mjs place it. A template with a
// marker belongs to one of /setup's opt-ins: it is applied only when the marker path
// exists in the repo, so a minimal install stays minimal.
export const FILE_TEMPLATES = [
  ["BACKLOG.md", "BACKLOG.md"],
  ["CARD.md", "cards/TEMPLATE.md"],
  ["CHECKLIST.md", "CHECKLIST.md", "CHECKLIST.md"],
  ["days/DAY.md", "days/DAY.md", "days"],
  // The runner's role files (trial F6, F28): project-neutral, the commands come from the
  // brief, which the runner fills from operatari.json.
  // Prefixed, so a repo's own builder.md or reviewer.md is left alone.
  ["agents/builder.md", ".claude/agents/operatari-builder.md"],
  ["agents/reviewer.md", ".claude/agents/operatari-reviewer.md"],
  ["agents/tester.md", ".claude/agents/operatari-tester.md"],
  ["agents/attacker.md", ".claude/agents/operatari-attacker.md"],
  ["agents/plan-checker.md", ".claude/agents/operatari-plan-checker.md"],
  // Turned on in .claude/settings.json by guards.mjs.
  ["hooks/guard-commands.mjs", ".claude/hooks/guard-commands.mjs"],
];

/** Files the owner fills in: theirs always differs, so a copy beside it says nothing. */
const OWNERS = new Set(["BACKLOG.md", "CHECKLIST.md"]);

/** The section of a repo's CLAUDE.md that is the kit's: its template, and its text in a CLAUDE.md. */
export const SECTION = "CLAUDE-section.md";
export function sectionIn(text) {
  const [, section] = /^(## How work is done here[\s\S]*?)(?=^## |(?![\s\S]))/m.exec(withEol(text, "lf")) ?? [];
  return section && `${section.trimEnd()}\n`;
}

/** The command skills that are also installed at user level, from templates/skills/<name>. */
export const COMMANDS = ["card", "park", "done", "handoff", "pickup", "no-comments", "plan"];

/** "BACKLOG.md" -> "BACKLOG.kit.md": the kit copy goes beside the file as name.kit.ext. */
export const kitName = (rel) => rel.replace(/(\.[^./]+)$/, ".kit$1");

export const defaultTarget = (env = process.env) =>
  env.OPERATARI_KIT_TARGET || env.RACHETARI_KIT_TARGET || join(homedir(), ".claude");

const shipped = (rel) => !rel.endsWith(".test.ts") && rel !== STAMP;

/** Sorted relative paths (forward slashes) of the files the kit ships under `dir`. */
export function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split("\\").join("/"))
    .filter(shipped)
    .sort();
}

/** One hash over the names and bytes of the shipped files. */
export function hashDir(dir) {
  const h = createHash("sha256");
  for (const rel of listFiles(dir)) {
    h.update(rel + "\0");
    h.update(readFileSync(join(dir, rel)));
    h.update("\0");
  }
  return h.digest("hex");
}

export function readStamp(dest) {
  try {
    return JSON.parse(readFileSync(join(dest, STAMP), "utf8"));
  } catch {
    return null;
  }
}

export const commandDir = (target, name) => join(resolve(target), "skills", name);
export const commandSource = (source, name) => join(source, "templates", "skills", name);

/** Per command: "current", "missing", "stale" or "foreign" (a folder the kit did not stamp). */
export function checkCommands({ target = defaultTarget(), source = SOURCE } = {}) {
  const out = [];
  for (const name of COMMANDS) {
    const from = commandSource(source, name);
    if (!existsSync(from)) continue;
    const dest = commandDir(target, name);
    const stamp = readStamp(dest);
    let state = "current";
    if (!existsSync(dest)) state = "missing";
    else if (!stamp) state = "foreign";
    else if (stamp.hash !== hashDir(from) || hashDir(dest) !== stamp.hash) state = "stale";
    out.push({ name, dest, state });
  }
  return out;
}

/** True when the repo's .gitignore ignores `.claude/skills/` (or all of `.claude/`). */
export function ignoresRepoSkills(repo) {
  try {
    return readFileSync(join(resolve(repo), ".gitignore"), "utf8")
      .split(/\r?\n/)
      .some((l) => /^\/?\.claude(\/skills)?\/?$/.test(l.trim()));
  } catch {
    return false;
  }
}

/** Every version of each template the kit has shipped (kit/template-history.mjs writes it). */
export const HISTORY = fileURLToPath(new URL("./template-history.json", import.meta.url));

/** A file's hash, but for its line endings and the model a repo picked for its /plan. */
export const fingerprint = (rel, text) =>
  createHash("sha256").update(withEol(rel === PLAN_COMMAND ? withoutModel(text) : text, "lf")).digest("hex").slice(0, 16);

export function shippedBefore(source = SOURCE) {
  try {
    return JSON.parse(readFileSync(join(source, basename(HISTORY)), "utf8"));
  } catch {
    return {};
  }
}

/** FILE_TEMPLATES, and every file of the commands, which go to `.claude/skills/<name>/`. */
export const templatesOf = (source) => [
  ...FILE_TEMPLATES,
  ...COMMANDS.flatMap((name) =>
    listFiles(commandSource(source, name)).map((f) => [`skills/${name}/${f}`, `.claude/skills/${name}/${f}`]),
  ),
];

/**
 * Apply the whole-file templates to a repo; an older version of the kit's own file is
 * replaced, and one the owner edited gets a `.kit` copy beside it, but for the ones the owner fills in (listed in `yours`). A command is skipped (listed in
 * `skipped`) when the repo gitignores `.claude/skills/`, or when the repo lacks it and the
 * user-level copy in `target` is current. An opt-in template whose marker the repo lacks is
 * left out (listed in `notOptedIn`). `dryRun` writes nothing and says what would happen.
 */
export function applyTemplates({ repo, source = SOURCE, target = defaultTarget(), dryRun = false }) {
  const out = { written: [], refreshed: [], same: [], kit: [], yours: [], skipped: [], notOptedIn: [] };
  const root = resolve(repo);
  const userLevel = new Map(checkCommands({ target, source }).map((c) => [c.name, c.state]));
  const ignored = ignoresRepoSkills(repo);
  const eol = detectEol(root);
  const history = shippedBefore(source);
  const isSkipped = (rel) => {
    const command = commandOf(rel);
    if (!command) return false;
    return ignored || (userLevel.get(command) === "current" && !existsSync(join(root, ".claude", "skills", command)));
  };
  const write = dryRun ? () => {} : writeTo;
  const files = [];
  for (const [name, rel, marker] of templatesOf(source)) {
    const from = join(source, "templates", name);
    if (!existsSync(from)) continue;
    if (marker && !existsSync(join(root, marker))) out.notOptedIn.push(rel);
    else if (isSkipped(rel)) out.skipped.push(rel);
    else files.push(stateOf({ rel, to: join(root, rel), want: withEol(readFileSync(from, "utf8"), eol), older: history[name] ?? [] }));
  }
  // A new SKILL.md beside an old script of the owner's asks it for what it can't do.
  const edited = new Set(files.filter((f) => f.state === "kit").map((f) => commandOf(f.rel)).filter(Boolean));
  for (const file of files) applyOne(file.state === "refreshed" && edited.has(commandOf(file.rel)) ? { ...file, state: "kit" } : file, out, write);
  return out;
}

const commandOf = (rel) => /^\.claude\/skills\/([^/]+)\//.exec(rel)?.[1];

function writeTo(to, text) {
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, Buffer.from(text));
}

/** A file of the kit's and the list of applyTemplates it goes in. */
function stateOf({ rel, to, want, older }) {
  const mine = existsSync(to) && fingerprint(rel, readFileSync(to, "utf8"));
  const state = () => {
    if (!mine) return "written";
    if (mine === fingerprint(rel, want)) return "same";
    if (OWNERS.has(rel)) return "yours";
    return older.includes(mine) ? "refreshed" : "kit";
  };
  return { rel, to, want, state: state() };
}

function applyOne({ rel, to, want, state }, out, write) {
  if (state === "written" || state === "refreshed") write(to, want);
  if (state === "kit") write(join(dirname(to), basename(kitName(rel))), want);
  out[state].push(state === "kit" ? kitName(rel) : rel);
}

/** What applyTemplates did, one line for each outcome that has files. */
export const describeApplied = (r) =>
  [
    ["written", r.written],
    ["refreshed (an older kit file, replaced)", r.refreshed],
    ["same", r.same],
    ["you edited it, or a file it works with (the kit's version is beside it)", r.kit],
    ["yours, left as it is", r.yours],
    ["skipped (gitignored, or the user-level copy is current)", r.skipped],
    ["not opted in (left out)", r.notOptedIn],
  ]
    .filter(([, files]) => files.length)
    .map(([what, files]) => `${what}: ${files.join(", ")}`);

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { target: { type: "string" }, "dry-run": { type: "boolean" } } });
    const dryRun = values["dry-run"] ?? false;
    if (dryRun) console.log("Nothing is written. It would be:");
    for (const line of describeApplied(applyTemplates({ repo: positionals[0] ?? ".", target: values.target ?? defaultTarget(), dryRun })))
      console.log(line);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
