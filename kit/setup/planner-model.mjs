// Puts rachetari.json's `models.roles.planner` into the repo's own /plan. A command's
// `model:` and `effort:` lines are the only thing Claude Code reads a command's model
// from, so without them the setting changed nothing.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PLAN_COMMAND = ".claude/skills/plan/SKILL.md";

const HEAD = /^---\r?\n[\s\S]*?\r?\n---(?=\r?\n)/;
const LINE = /^(?:model|effort):.*\r?\n/gm;

/** A command's text with this model and effort in its frontmatter, in place of its own. */
export function withModel(text, { model, effort }) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return text.replace(HEAD, (head) =>
    head.replace(LINE, "").replace(/---$/, `model: ${model}${eol}effort: ${effort}${eol}---`),
  );
}

/** The text without its model and effort: what the kit wrote, whatever the repo picked. */
export const withoutModel = (text) => text.replace(HEAD, (head) => head.replace(LINE, ""));

/** Writes the role into the repo's /plan. Returns the line that says what happened. */
export function setPlanner(dir, role, { dryRun = false } = {}) {
  if (!role?.model || !role.effort) return "planner: none set, so /plan runs on its own model";
  const file = join(dir, PLAN_COMMAND);
  if (!existsSync(file))
    return `planner: ${PLAN_COMMAND} is not in this repo, so models.roles.planner changes nothing and /plan runs on its own model`;
  const before = readFileSync(file, "utf8");
  const after = withModel(before, role);
  if (after !== before && !dryRun) writeFileSync(file, after);
  return `planner: /plan runs on ${role.model}, ${role.effort}`;
}
