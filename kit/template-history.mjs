#!/usr/bin/env node
// Writes kit/setup/template-history.json: a hash of every version of each whole-file
// template the kit has shipped, and of the CLAUDE.md section. With it /setup can tell an older kit file, which it
// replaces, from one the owner edited, which it leaves alone.
// Run it after changing a template: node kit/template-history.mjs [--from-git]
//   --from-git   also add every version in this repo's history, on any branch: a repo may have
//                been set up from one that isn't merged
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { HISTORY, SECTION, SOURCE, fingerprint, templatesOf } from "./setup/apply-templates.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
const all = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, "utf8")) : {};

for (const [name, rel] of [...templatesOf(SOURCE), [SECTION, "CLAUDE.md"]]) {
  const seen = new Set(all[name]);
  const path = `kit/setup/templates/${name}`;
  if (process.argv.includes("--from-git"))
    for (const commit of git("log", "--all", "--format=%H", "--diff-filter=AM", "--", path).split("\n").filter(Boolean).reverse())
      seen.add(fingerprint(rel, git("show", `${commit}:${path}`)));
  seen.add(fingerprint(rel, readFileSync(join(SOURCE, "templates", name), "utf8")));
  all[name] = [...seen];
}
writeFileSync(HISTORY, `${JSON.stringify(all, null, 2)}\n`);
console.log(`${Object.keys(all).length} templates, ${Object.values(all).flat().length} versions`);
