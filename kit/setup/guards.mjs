#!/usr/bin/env node
// Turns on Operatari's guard rules in a repo: `.claude/settings.json` denies merging a pull
// request and marking one ready, and runs the guard hook (.claude/hooks/guard-commands.mjs,
// which apply-templates.mjs writes) before every command. Adds to the owner's settings and
// changes none of them.
// Usage: node guards.mjs [<repo dir>] [--dry-run]
// Exit: 0 in place; 2 nothing written: settings.json can't be read.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { detectEol, withEol } from "./eol.mjs";

const FILE = ".claude/settings.json";
const DENY = ["Bash(gh pr merge *)", "Bash(gh pr ready *)"];
const HOOK = {
  matcher: "Bash|PowerShell",
  hooks: [{ type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/guard-commands.mjs"', timeout: 10 }],
};

export function run(dir, { dryRun = false } = {}) {
  const file = join(dir, FILE);
  let settings = {};
  if (existsSync(file))
    try {
      settings = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      return { status: "error", lines: [`${FILE} is not valid JSON, left as it is: ${e.message}`] };
    }
  const deny = settings.permissions?.deny ?? [];
  const before = settings.hooks?.PreToolUse ?? [];
  const missing = DENY.filter((rule) => !deny.includes(rule));
  const hasHook = JSON.stringify(before).includes("guard-commands.mjs");
  if (missing.length === 0 && hasHook) return { status: "ok", lines: [`${FILE} already has the guard rules`], added: [] };
  const next = {
    ...settings,
    permissions: { ...settings.permissions, deny: [...deny, ...missing] },
    hooks: { ...settings.hooks, PreToolUse: hasHook ? before : [...before, HOOK] },
  };
  if (!dryRun) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, withEol(`${JSON.stringify(next, null, 2)}\n`, detectEol(dir)));
  }
  const added = [...missing, ...(hasHook ? [] : ["the guard hook"])];
  return { status: "ok", lines: [`${FILE} ${dryRun ? "would get" : "now has"}: ${added.join(", ")}`], added };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const { status, lines } = run(resolve(args.find((a) => !a.startsWith("--")) ?? "."), { dryRun: args.includes("--dry-run") });
  for (const line of lines) console.log(line);
  process.exitCode = status === "ok" ? 0 : 2;
}
