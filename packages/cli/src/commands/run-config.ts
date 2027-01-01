/** Small readers for operatari.json values `operatari run` takes. */

import {
  agentEnvProblems,
  type CardRunInput,
  DEFAULT_ROLE_MODELS,
} from "@arynbht/operatari-runner";

/**
 * operatari.json `models.roles`, without a reviewer that is only the kit's default:
 * `/setup` writes one into every repo, and a named reviewer turns off the lighter one a
 * small diff gets. The owner keeps the default for every diff by listing
 * `models.roles.reviewer` in `userOwned`.
 */
function chosenRoles(
  roles: Record<string, unknown>,
  userOwned: unknown,
): Record<string, unknown> {
  const r = roles.reviewer as { model?: unknown; effort?: unknown } | undefined;
  const kit = DEFAULT_ROLE_MODELS.reviewer;
  const owned =
    Array.isArray(userOwned) && userOwned.includes("models.roles.reviewer");
  if (owned || r?.model !== kit.model || r.effort !== kit.effort) return roles;
  const rest = { ...roles };
  delete rest.reviewer;
  return rest;
}

/** operatari.json `budget.cardUsd` (refit 4.19): absent, or dollars above 0. */
function cardBudget(
  path: string,
  budget: unknown,
): { budget?: { cardUsd: number } } {
  if (budget === undefined) return {};
  const usd = (budget as { cardUsd?: unknown } | null)?.cardUsd;
  if (usd === undefined) return {};
  if (typeof usd !== "number" || !(usd > 0))
    throw new Error(`${path}: budget.cardUsd must be a dollar amount above 0`);
  return { budget: { cardUsd: usd } };
}

/** An optional whole number of operatari.json: absent, or from 1 to `most`. */
function wholeNumber<K extends string>(
  path: string,
  j: Record<string, unknown>,
  key: K,
  most: number,
): Partial<Record<K, number>> {
  const v = j[key];
  if (v === undefined) return {};
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > most)
    throw new Error(`${path}: ${key} must be a whole number, 1 to ${most}`);
  return { [key]: v } as Partial<Record<K, number>>;
}

const LOOKS = ["tester", "attacker"] as const;

/** operatari.json `lastLook`: who looks at the whole run; `[]` is nobody. */
function lastLook(
  path: string,
  v: unknown,
): { lastLook?: (typeof LOOKS)[number][] } {
  if (v === undefined) return {};
  const ok = Array.isArray(v) && v.every((r) => LOOKS.includes(r as "tester"));
  if (!ok)
    throw new Error(
      `${path}: lastLook must be a list of "tester" and "attacker"`,
    );
  return { lastLook: v as (typeof LOOKS)[number][] };
}

/** A plausible git branch name: no spaces, no leading `-`, no `..`. */
export function isBranchName(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[A-Za-z0-9._/-]+$/.test(v) &&
    !v.startsWith("-") &&
    !v.includes("..")
  );
}

/** An optional operatari.json choice: absent is fine, anything outside `allowed` refuses. */
function oneOf<K extends string, V extends string>(
  path: string,
  j: Record<string, unknown>,
  key: K,
  allowed: readonly V[],
): Partial<Record<K, V>> {
  const v = j[key];
  if (v === undefined) return {};
  if (typeof v !== "string" || !allowed.includes(v as V))
    throw new Error(
      `${path}: ${key} must be ${allowed.map((a) => `"${a}"`).join(" or ")}`,
    );
  return { [key]: v } as Partial<Record<K, V>>;
}

/** An entry of `commands.also`; its folder can't lead out of the repo. */
function isPartCheck(v: unknown): boolean {
  const p = v as { name?: unknown; dir?: unknown; run?: unknown } | null;
  return (
    typeof p?.name === "string" &&
    typeof p.dir === "string" &&
    !/^([/\\]|[A-Za-z]:)/.test(p.dir) &&
    !p.dir.split(/[/\\]/).includes("..") &&
    Array.isArray(p.run) &&
    p.run.every((a) => typeof a === "string")
  );
}

/** operatari.json `commands`, refused when an optional one isn't a list of strings. */
function checkOptional(path: string, commands: object): object {
  for (const name of ["screenshots", "full"] as const) {
    const v = (commands as Record<typeof name, unknown>)[name];
    const isArgv = Array.isArray(v) && v.every((a) => typeof a === "string");
    if (v !== undefined && !isArgv)
      throw new Error(`${path}: commands.${name} must be a list of strings`);
  }
  const also = (commands as { also?: unknown }).also;
  if (also !== undefined && !(Array.isArray(also) && also.every(isPartCheck)))
    throw new Error(
      `${path}: commands.also must be a list of { "name", "dir", "run" }, "dir" a folder in the repo and "run" a list of strings`,
    );
  return commands;
}

/** operatari.json as a run needs it; throws a message that names the file. */
export async function loadConfig(
  fs: { readText(path: string): Promise<string> },
  path: string,
): Promise<CardRunInput["config"]> {
  let raw: unknown;
  let text: string;
  try {
    text = await fs.readText(path);
  } catch (e) {
    if ((e as { code?: unknown }).code !== "ENOENT")
      throw new Error(`cannot read ${path}: ${(e as Error).message}`);
    throw new Error(
      "this project isn't set up yet (it has no operatari.json). Type /setup in Claude Code in this folder first",
    );
  }
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`cannot read ${path}: ${(e as Error).message}`);
  }
  const j = raw as Record<string, unknown> | null;
  if (
    !j ||
    typeof j !== "object" ||
    typeof j.riskPaths !== "object" ||
    !j.riskPaths
  )
    throw new Error(`${path} has no riskPaths`);
  const models = j.models as { roles?: Record<string, unknown> } | undefined;
  const integration = j.integration;
  if (integration !== undefined && !isBranchName(integration))
    throw new Error(
      `${path}: integration must be a branch name, such as "develop" or "main"`,
    );
  const envProblems = agentEnvProblems(j.agentEnv);
  if (envProblems.length > 0)
    throw new Error(`${path}: ${envProblems.join("; ")}`);
  return {
    riskPaths: j.riskPaths as Record<string, string[]>,
    ...(typeof integration === "string" ? { integration } : {}),
    ...(j.agentEnv !== undefined
      ? { agentEnv: { pass: (j.agentEnv as { pass: string[] }).pass } }
      : {}),
    ...(models && typeof models === "object" && models.roles
      ? { models: { roles: chosenRoles(models.roles, j.userOwned) as never } }
      : {}),
    ...cardBudget(path, j.budget),
    ...wholeNumber(path, j, "agentMinutes", 240),
    ...wholeNumber(path, j, "fullCheckEvery", 50),
    ...(j.commands && typeof j.commands === "object"
      ? { commands: checkOptional(path, j.commands) as never }
      : {}),
    ...(j.agentPermissions && typeof j.agentPermissions === "object"
      ? { agentPermissions: j.agentPermissions as never }
      : {}),
    ...lastLook(path, j.lastLook),
    ...oneOf(path, j, "deliver", ["merge", "pr"] as const),
    ...oneOf(path, j, "review", ["end", "per-card"] as const),
  };
}
