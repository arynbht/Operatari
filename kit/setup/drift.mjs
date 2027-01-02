#!/usr/bin/env node
// What in a repo's setup no longer fits its code: a part nothing checks, a check GitHub
// doesn't run, files of sign-in or money the settings don't call sensitive, kit files that
// are out of date. `/plan` and `operatari run` show it, and `/setup check` is this alone.
// Reads only, asks the network nothing, and never fixes: each line names the `/setup` part
// that does. What the owner wants left alone is in operatari.json `setup.leave`
// (operatari-json.mjs --leave), and isn't said again.
// Sensitive files are found by their names: a `member.ts` that decides who is signed in takes a
// reader, which is `/setup security`.
// Usage: node drift.mjs [<repo dir>] [--json]
// Exit: 0 nothing to say, or the repo isn't set up; 1 something is out of date; 2 operatari.json can't be read.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { applyTemplates, defaultTarget, fingerprint, SECTION, sectionIn, shippedBefore, SOURCE } from "./apply-templates.mjs";
import { deploysIn, detectDeploy, unfilledIn } from "./cd-template.mjs";
import { gaps } from "./check-commands.mjs";
import { detectStack, isKitDraft, missingSteps, runsOnPrs, runsOnPush } from "./ci-template.mjs";
import { run as guards } from "./guards.mjs";
import { configPath } from "./old-name.mjs";
import { run as settings } from "./operatari-json.mjs";
import { COMMAND_NAMES } from "./operatari-defaults.mjs";
import { isSource } from "./stacks.mjs";
import { globToRegExp } from "./templates/skills/plan/plan.mjs";

const list = (v) => (Array.isArray(v) ? v : []);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Joined for a sentence, the first few of them. */
const some = (items, most = 4) => items.slice(0, most).join(", ") + (items.length > most ? ` and ${items.length - most} more` : "");

const readText = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

function trackedFiles(dir, ...more) {
  try {
    return execFileSync("git", ["ls-files", "-z", ...more], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean);
  } catch {
    return [];
  }
}

/** The names, `lint (Rust, src-tauri)`, as `["Rust, src-tauri", ["lint"]]`; one with no part under "". */
function byPart(names) {
  const parts = new Map();
  for (const name of names) {
    const [, what, part = ""] = /^(.*?)(?: \((.+)\))?$/.exec(name);
    parts.set(part, [...(parts.get(part) ?? []), what]);
  }
  return [...parts];
}
/** "Rust, src-tauri" in words. */
const inWords = (part) => part.replace(/^(.*), (.+)$/, "$1 code in $2").replace(/^([^,]+)$/, (p) => (p.includes(" code in ") ? p : `${p} code`));

/** Scripts the settings run that package.json no longer has: every card would fail on one. */
function goneScripts(dir, commands) {
  const all = [...COMMAND_NAMES.map((name) => ({ dir: ".", run: commands[name] })), ...list(commands.also)];
  return all.flatMap(({ dir: at, run }) => {
    const [pm, verb, script] = list(run);
    if (!/^(?:npm|pnpm|yarn|bun)$/.test(pm) || verb !== "run" || !script) return [];
    const text = readText(join(dir, at, "package.json"));
    try {
      return JSON.parse(text).scripts?.[script] ? [] : [{ script, at }];
    } catch {
      return [{ script, at }];
    }
  });
}

/** What the runner checks a card with, against what is there to check. */
function checks(dir, before, after) {
  const found = [];
  const add = (id, say) => found.push({ part: "ci", ids: [id], say });
  const wasOff = COMMAND_NAMES.filter((n) => list(before[n]).length === 0 && n in before && JSON.stringify(after[n]) !== JSON.stringify(before[n]));
  if (wasOff.length) add(`checks:${wasOff.join("+")}`, `The project has a command for ${some(wasOff)} now, and cards don't run it`);
  const known = new Set(list(before.also).map((a) => a.name));
  const fresh = list(after.also).filter((a) => !known.has(a.name)).map((a) => a.name);
  for (const [part, what] of byPart(fresh)) add(`checks:${part || what.join("+")}`, part ? `No card checks the ${inWords(part)} (${some(what)})` : `The project can check ${some(what)}, and cards don't`);
  for (const g of gaps(dir, after))
    add(
      `tests:${g.language ?? `${g.stack}, ${g.path || "root"}`}`,
      g.language ? `Nothing checks the ${g.language} code (${count(g.files, "file")}, such as ${g.such})` : `The ${g.stack} code in ${g.path || "the main folder"} has no tests to run`,
    );
  for (const { dir: at, name, run } of list(before.also))
    if (run?.length && !existsSync(join(dir, at))) add(`gone:${name}`, `Cards are still checked with "${name}", and its folder ${at} is gone`);
  for (const { script, at } of goneScripts(dir, before))
    if (existsSync(join(dir, at))) add(`gone:${at}:${script}`, `Cards are checked with the "${script}" script, and ${at === "." ? "" : `${at}/`}package.json has none, so every card would fail`);
  return found;
}

const workflowsOf = (dir) => {
  const folder = join(dir, ".github", "workflows");
  return existsSync(folder) ? readdirSync(folder).filter((f) => /\.ya?ml$/.test(f)).map((f) => ({ file: f, text: readText(join(folder, f)) })) : [];
};

/** What GitHub runs on a pull request, against the same. A draft of the kit's isn't the repo's CI. */
function ci(dir, { commands, integration = "develop" }, all) {
  const drafts = all.filter((w) => isKitDraft(w.file)).map((w) => w.file);
  const live = all.filter((w) => !isKitDraft(w.file));
  const own = [...ownCi(dir, commands, live), ...afterMerge(integration, live)];
  return drafts.length
    ? [...own, { part: "ci", ids: ["ci:draft"], say: `GitHub runs ${drafts.join(", ")} beside the project's own workflow. It is a draft: move what that lacks over, then delete it` }]
    : own;
}

function ownCi(dir, commands, workflows) {
  const stack = detectStack(dir, commands);
  if (stack.kind === "unknown") return [];
  const onPrs = workflows.filter((w) => runsOnPrs(w.text));
  if (onPrs.length === 0) return [{ part: "ci", ids: ["ci:none"], say: "GitHub checks nothing when a pull request is opened" }];
  const lacks = missingSteps(stack, onPrs.map((w) => w.text).join("\n"));
  return byPart(lacks).map(([part, what]) =>
    part
      ? { part: "ci", ids: [`ci:${part}`], say: `On a pull request, GitHub doesn't check the ${inWords(part)} (${some(what)})` }
      : { part: "ci", ids: what.map((w) => `ci:${w}`), say: `On a pull request, GitHub's checks leave out: ${some(what, 8)}` },
  );
}

/** A low-risk card merges with no pull request, so the push is when GitHub can check it. */
function afterMerge(integration, workflows) {
  const checks = workflows.filter((w) => runsOnPrs(w.text));
  if (checks.length === 0 || checks.some((w) => runsOnPush(w.text, integration))) return [];
  return [{ part: "ci", ids: [`ci:push:${integration}`], say: `Cards merge into ${integration}, and GitHub checks no push to it` }];
}

/** Words in a file's path that say what it handles. A design's tokens are not a secret. */
const SENSITIVE = {
  "sign-in": /^(?:auth|oauth|sso|log-?(?:in|on)|sign-?(?:in|on|up|out)|sessions?|passwords?|passkeys?|tokens?|jwt|permissions?|credentials?|secrets?)$/,
  money: /^(?:billing|payments?|checkout|stripe|paypal|invoices?|subscriptions?|payouts?|refunds?)$/,
  "personal data": /^(?:personal-?data|pii|gdpr|kyc|passports?|ssn|patients?|medical)$/,
};
/** A screen that shows money decides nothing about it. */
const SCREEN = /\.(?:tsx|jsx|vue|svelte)$/;
const LOOKS = /(?:^|\/)(?:styles?|themes?|design|ui|css)(?:\/|\.)/i;
const NOT_THE_APP = /(?:^|\/)(?:tests?|__tests__|e2e|fixtures|examples|docs|skills|cards|scripts|node_modules|\.[^/]+)\/|[._-](?:test|spec|stories)\./i;

/** A path's segment as the words it may be: whole, and split at `.`, `-`, `_` and a capital. */
function wordsIn(segment) {
  const plain = segment.replace(/[[\](){}@]/g, "").replace(/^\.+/, "");
  const split = plain.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  return new Set([split, split.replace(/\.\w+$/, ""), ...split.split(/[._-]+/), ...split.split(/[._]+/)]);
}

/** `[group, glob]` for a file whose path names something sensitive; the glob is its folder when that is what does. */
function sensitive(file) {
  const segments = file.split("/");
  for (const [group, words] of Object.entries(SENSITIVE))
    for (const [i, segment] of segments.entries()) {
      const hit = [...wordsIn(segment)].find((w) => words.test(w));
      if (!hit || (hit.startsWith("token") && LOOKS.test(file))) continue;
      if (group === "money" && i === segments.length - 1 && SCREEN.test(segment)) continue;
      // `[id]` and `(app)` mean something else in a glob.
      const at = segments.slice(0, i + 1).map((s) => (/[[\](){}]/.test(s) ? "*" : s)).join("/");
      return [group, i < segments.length - 1 ? `${at}/**` : at];
    }
  return undefined;
}

function security(dir, riskPaths, workflows) {
  const covered = Object.values(riskPaths ?? {}).flatMap(list).map(globToRegExp);
  const groups = new Map();
  for (const file of trackedFiles(dir)) {
    if (!isSource(file) || NOT_THE_APP.test(file) || covered.some((re) => re.test(file))) continue;
    const [group, glob] = sensitive(file) ?? [];
    if (group) groups.set(group, [...(groups.get(group) ?? []), { file, glob }]);
  }
  // Left alone file by file: a folder's would hide what is added to it later.
  const found = [...groups].map(([group, files]) => ({
    part: "security",
    ids: files.map((f) => `sensitive:${f.file}`),
    say: `These look like ${group}, and the settings don't keep them for you: `,
    files,
  }));
  const scans = workflows.some((w) => w.text.includes("semgrep")) && !existsSync(join(dir, ".github", "semgrep.yml"));
  return scans ? [...found, { part: "security", ids: ["security:rules"], say: "The code scan on GitHub has no rules file (.github/semgrep.yml)" }] : found;
}

function rules(dir, target, history) {
  const found = [];
  const add = (id, say) => found.push({ part: "rules", ids: [id], say });
  const guard = guards(dir, { dryRun: true });
  if (guard.added?.length) add("rules:guards", `The guard that keeps an agent from merging, or pushing to main, isn't complete. Missing: ${some(guard.added)}`);
  const { written, refreshed } = applyTemplates({ repo: dir, target, dryRun: true });
  if (written.length) add("rules:missing", `Files of Operatari's own are missing: ${some(written)}`);
  if (refreshed.length) add("rules:old", `Files of Operatari's own are older than this machine's copy: ${some(refreshed)}`);
  const claude = readText(join(dir, "CLAUDE.md"));
  const section = sectionIn(claude);
  const latest = sectionIn(readText(join(SOURCE, "templates", SECTION)));
  if (!/^#+ How work is done here/m.test(claude)) add("rules:section", 'CLAUDE.md has no "How work is done here" section, so a session here doesn\'t know the rules');
  else if (section && section !== latest && list(history[SECTION]).includes(fingerprint("CLAUDE.md", section)))
    add("rules:section-old", 'The "How work is done here" section of CLAUDE.md is an older one, and the files of Operatari\'s own may say something else');
  // `.github/ci.kit.yml` has a line of its own.
  const beside = trackedFiles(dir, "--cached", "--others", "--exclude-standard").filter((f) => /\.kit\.[^./]+$/.test(f) && !f.startsWith(".github/") && existsSync(join(dir, f)));
  if (beside.length) found.push({ part: "rules", ids: beside.map((f) => `kit-copy:${f}`), say: `Operatari's newer files wait beside yours, to be merged and then deleted: ${some(beside)}` });
  return found;
}

/** What is only worth setting up once the project gets there. */
function deploy(dir, workflows) {
  const stage = /^Stage:\s*([A-Za-z]+)/m.exec(readText(join(dir, "CHECKLIST.md")))?.[1]?.toLowerCase();
  const { deploys, installed, signals } = detectDeploy(dir);
  if (!["hardening", "live"].includes(stage)) return [];
  const line = (id, say) => [{ part: "deploy", ids: [`deploy:${id}`], say }];
  const at = `The project is at "${stage}"`;
  if (!deploys)
    return installed && !workflows.some((w) => /tauri|electron/i.test(w.text))
      ? line("installers", `${at} and is an app people install (${installed}), and no workflow builds its installers`)
      : [];
  const todo = workflows.filter((w) => unfilledIn(w.text)).map((w) => w.file);
  const tried = readText(join(dir, "stranger.json"));
  return [
    ...(workflows.some((w) => deploysIn(w.text)) ? [] : line("workflow", `${at} and deploys (${some(signals)}), and no workflow does it`)),
    ...(todo.length ? line("todo", `${at}, and ${todo.join(", ")} still has blanks (a TODO, or the database), so a release would stop`) : []),
    ...(tried ? [] : line("stranger", `${at} and nobody has tried to break in: \`operatari stranger --init\``)),
    ...(blanksIn(tried) ? line("stranger-blanks", `stranger.json still has ${count(blanksIn(tried), "blank")} to fill in, so most of the break-in test isn't tried`) : []),
  ];
}

/** The `<...>` left in a stranger.json, outside its notes. */
const blanksIn = (text) => text.split("\n").filter((l) => !/^\s*"\/\//.test(l) && /"[^"]*<[^<>"]+>[^"]*"/.test(l)).length;

/**
 * `{ status, found }`: `found` is a list of `{ part, ids, say }`, where `part` is the
 * `/setup` part that settles it and `ids` are what `--leave` takes. Sensitive files come
 * with `globs`, patterns that would cover them.
 */
export function drift(dir, { target = defaultTarget(), history = shippedBefore() } = {}) {
  if (!existsSync(configPath(dir))) return { status: "not set up", found: [] };
  const { status, lines, config } = settings(dir, { dryRun: true });
  if (status === "error") return { status, lines, found: [] };
  const now = JSON.parse(readText(configPath(dir)));
  const left = new Set(list(now.setup?.leave));
  const workflows = workflowsOf(dir);
  const found = [
    ...checks(dir, now.commands ?? {}, config.commands),
    ...ci(dir, config, workflows),
    ...security(dir, now.riskPaths, workflows),
    ...rules(dir, target, history),
    ...deploy(dir, workflows),
  ].flatMap(({ files, ...f }) => {
    const ids = f.ids.filter((id) => !left.has(id));
    if (ids.length === 0) return [];
    if (!files) return [{ ...f, ids }];
    const globs = [...new Set(files.filter((x) => ids.includes(`sensitive:${x.file}`)).map((x) => x.glob))];
    return [{ ...f, ids, globs, say: f.say + some(globs) }];
  });
  return { status: "ok", found };
}

/** The lines a person reads. */
export function describe({ status, lines, found }) {
  if (status === "error") return lines;
  if (status === "not set up") return ["This project isn't set up for Operatari: no operatari.json"];
  if (found.length === 0) return ["Setup still fits the code, as far as names and commands show"];
  const parts = [...new Set(found.map((f) => f.part))];
  return [
    `Setup no longer fits the code in ${count(found.length, "place")}. Nothing was changed:`,
    ...found.map((f) => `- ${f.say} (/setup ${f.part})`),
    `To fix: ${parts.map((p) => `/setup ${p}`).join(", ")}. What you want left as it is isn't said again once you say so there.`,
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const result = drift(resolve(args.find((a) => !a.startsWith("--")) ?? "."));
  console.log(args.includes("--json") ? JSON.stringify(result, null, 2) : describe(result).join("\n"));
  process.exitCode = result.status === "error" ? 2 : result.found.length ? 1 : 0;
}
