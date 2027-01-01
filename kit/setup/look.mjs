#!/usr/bin/env node
// What /setup has to know before it writes: the branch, whether this copy is tidy, and
// whether the owner already chose a branch flow. Reads only, and asks the network nothing.
// Usage: node look.mjs [<repo dir>]
// Exit: 0 go on; 1 stop and show the owner: this copy is too messy to work in, or Operatari
//       is set up on another branch; 2 not a git repo.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** This many unsaved files is a missing .gitignore or a stale copy, not work in progress. */
const MESSY = 50;

const gitIn = (dir) => (...args) => {
  try {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).trimEnd();
  } catch {
    return undefined;
  }
};

/** The default branch: what origin says, else `main` or `master`, else the one there is. */
function defaultBranch(git) {
  const named = git("symbolic-ref", "--short", "refs/remotes/origin/HEAD")?.replace(/^origin\//, "");
  if (named) return named;
  const all = (git("branch", "--format=%(refname:short)") ?? "").split("\n").filter(Boolean);
  return ["main", "master"].find((b) => all.includes(b)) ?? git("branch", "--show-current");
}

/** Unsaved files as `[folder, count]`, the fullest first. */
function unsaved(git) {
  const files = (git("status", "--porcelain", "-uall") ?? "").split("\n").filter(Boolean).map((l) => l.slice(3).replace(/^"/, ""));
  const byFolder = new Map();
  for (const f of files) {
    const folder = f.includes("/") ? f.split("/").slice(0, -1).slice(0, 2).join("/") : f;
    byFolder.set(folder, (byFolder.get(folder) ?? 0) + 1);
  }
  return { count: files.length, folders: [...byFolder].sort((a, b) => b[1] - a[1]) };
}

/** The branch flow the owner chose: not the default a run with nobody there wrote down. */
function chosenFlow(dir) {
  try {
    const { integration, notes = [] } = JSON.parse(readFileSync(join(dir, "operatari.json"), "utf8"));
    return notes.some((n) => /branch\s+flow not asked/.test(n)) ? undefined : integration;
  } catch {
    return undefined;
  }
}

/** A branch that holds Operatari when this one doesn't: setting this one up would undo it. */
function setUpOn(git, dir) {
  if (existsSync(join(dir, "operatari.json"))) return undefined;
  return ["develop", "origin/develop"].find((b) =>
    ["operatari.json", "rachetari.json"].some((f) => git("cat-file", "-e", `${b}:${f}`) !== undefined),
  );
}

/** origin with no branch at all: nothing else can be made there yet. */
const isOriginEmpty = (git) =>
  Boolean(git("remote", "get-url", "origin")) && !git("branch", "-r", "--format=%(refname:short)");

export function look(dir) {
  const git = gitIn(dir);
  if (git("rev-parse", "--git-dir") === undefined) return { status: "error", lines: ["this folder is not a git repo: run `git init` first"] };
  const { count, folders } = unsaved(git);
  const behind = Number(git("rev-list", "--count", "HEAD..@{upstream}") ?? 0);
  const isMessy = count >= MESSY;
  const flow = chosenFlow(dir);
  const elsewhere = setUpOn(git, dir);
  const where = folders.slice(0, 5).map(([folder, n]) => `${folder} (${n})`).join(", ");
  return {
    status: isMessy || elsewhere ? "stop" : "ok",
    lines: [
      `branch: ${git("branch", "--show-current") || "none (detached)"}; default branch: ${defaultBranch(git)}`,
      count === 0 ? "unsaved files: none" : `unsaved files: ${count}, most in ${where}. They are not /setup's: never commit them`,
      ...(isMessy ? [`STOP: ${count} unsaved files. Either .gitignore lacks one of these folders, or this copy is out of date. Show the owner this line and change nothing`] : []),
      ...(elsewhere ? [`STOP: ${elsewhere} already has Operatari and this branch doesn't. Switch to develop and run this again there`] : []),
      ...(isOriginEmpty(git) ? [`origin has no branches, as of the last fetch: the owner pushes ${defaultBranch(git)} first, before the branches command can work`] : []),
      ...(behind > 0 ? [`behind its remote by ${behind} commits, as of the last fetch: fast-forward before you start`] : []),
      flow ? `branch flow: already chosen (integration: ${flow}), don't ask` : "branch flow: not chosen yet, ask",
      existsSync(join(dir, "operatari.json")) ? "set up before: yes, this is a re-run" : "set up before: no",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { status, lines } = look(resolve(process.argv[2] ?? "."));
  for (const line of lines) console.log(line);
  process.exitCode = { ok: 0, stop: 1, error: 2 }[status];
}
