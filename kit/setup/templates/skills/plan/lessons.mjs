#!/usr/bin/env node
// LESSONS.md: what went wrong here before, for the next card that touches the same files.
// The runner gives a card's agents the lessons whose files the card names, and no others.
//
//   node lessons.mjs found [<repo>]  what went wrong in runs since the file was last settled
//   node lessons.mjs check [<repo>]  what is wrong with the file: too long, a lesson without
//                                    its proof or files, files that are gone
//
// A lesson is one bullet, on one line:
//   - <what to do> · happened: <what, which card, which day> · files: `src/a/**`, `src/b.ts`
// and one line of the file says how far the runs were read: `Runs read up to: <time>`.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { globToRegExp } from "./plan.mjs";

export const MOST_LINES = 200;
const SHOWN = 40;
const LESSON = /^- (.+?) · happened: (.+?) · files: (.+)$/;
const READ = /^Runs read up to: (\S+)$/m;

/** Stops another line tells already: the review's own, or the card it waited for. */
const SAID_ALREADY = new Set(["parent-held", "review-blocked", "checks-failed-twice"]);

const text = (file) => (existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "");
const oneLine = (s, most = 320) => {
  const line = String(s ?? "").replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
};

/** The lessons of a LESSONS.md, and its bullets that aren't one. */
export function readLessons(md) {
  const lessons = [];
  const odd = [];
  for (const line of md.split("\n").filter((l) => l.startsWith("- "))) {
    const m = LESSON.exec(line);
    const files = [...(m?.[3] ?? "").matchAll(/`([^`]+)`/g)].map((f) => f[1]);
    if (m && files.length > 0) lessons.push({ say: m[1], happened: m[2], files });
    else odd.push(line);
  }
  return { lessons, odd, readTo: READ.exec(md)?.[1] };
}

/** What an event says went wrong, or nothing. Once per card and text. */
function wrong(e) {
  const at = (what) => ({ t: e.t, card: e.cardId ?? "whole run", what: oneLine(what) });
  switch (e.type) {
    case "verdict":
      return (e.findings ?? [])
        .filter((f) => f.severity === "blocking")
        .map((f) => at(`the reviewer sent it back: ${f.text}${f.where ? ` (${f.where})` : ""}`));
    case "check-finished":
      return e.ok ? [] : [at(`checks failed: ${(e.failed ?? []).join(", ")}`)];
    case "held":
      return SAID_ALREADY.has(e.reason) ? [] : [at(`stopped (${e.reason}): ${e.detail}`)];
    case "last-look":
      return (e.findings ?? [])
        .filter((f) => f.severity === "broken")
        .map((f) => at(`the ${e.role} found: ${f.what}`));
    case "full-check":
      return e.result === "failed" ? [at(`the merged code failed its full check: ${e.detail}`)] : [];
    default:
      return [];
  }
}

/** What went wrong in the log's runs after `since`, oldest first. */
export function found(log, since = "") {
  const seen = new Set();
  return log
    .split("\n")
    .flatMap((line) => {
      try {
        const e = JSON.parse(line);
        return e.t > since ? wrong(e) : [];
      } catch {
        return [];
      }
    })
    .filter(({ card, what }) => !seen.has(`${card} ${what}`) && seen.add(`${card} ${what}`));
}

function foundLines(repo) {
  const { lessons, readTo } = readLessons(text(join(repo, "LESSONS.md")));
  const all = found(text(join(repo, ".operatari/events.ndjson")), readTo);
  if (all.length === 0) return `Nothing went wrong in a run on this computer${readTo ? ` since ${readTo}` : ""}.`;
  const last = all.slice(-SHOWN);
  return [
    `${all.length} things went wrong in runs on this computer${readTo ? ` since ${readTo}` : ""}${all.length > SHOWN ? `; the newest ${SHOWN}` : ""}:`,
    ...last.map((w) => `- ${w.t.slice(0, 10)} ${w.card}: ${w.what}`),
    "",
    `LESSONS.md has ${lessons.length} lesson${lessons.length === 1 ? "" : "s"}. When it is settled, its line is: Runs read up to: ${all.at(-1).t}`,
  ].join("\n");
}

/** What is wrong with the file, against the files the repo has. */
export function lessonProblems(md, files) {
  const { lessons, odd } = readLessons(md);
  const lines = md.trimEnd().split("\n").length;
  return [
    ...(lines > MOST_LINES ? [`${lines} lines, and ${MOST_LINES} is the most: nobody reads more. Drop what no longer happens`] : []),
    ...odd.map((l) => `not a lesson (- <what to do> · happened: … · files: \`…\`): ${oneLine(l, 100)}`),
    ...lessons
      .filter((l) => !l.files.some((g) => files.some((f) => globToRegExp(g).test(f))))
      .map((l) => `its files are gone, so drop it or name where they went: ${oneLine(l.say, 100)}`),
  ];
}

function main([cmd, dir]) {
  const repo = resolve(dir ?? ".");
  if (cmd === "found") {
    console.log(foundLines(repo));
    return 0;
  }
  if (cmd !== "check") {
    console.error("usage: node lessons.mjs found|check [<repo>]");
    return 2;
  }
  const md = text(join(repo, "LESSONS.md"));
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: repo, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n");
  const problems = md ? lessonProblems(md, files) : [];
  console.log(problems.length > 0 ? problems.map((p) => `- ${p}`).join("\n") : md ? "LESSONS.md is fine." : "No LESSONS.md.");
  return problems.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
