import picomatch from "picomatch";

import type { CardRunInput, RoleModel } from "./types.js";

/** The risk paths where a builder's mistake costs most; `custom` is where the owner says so. */
const HARD_RISKS = ["auth", "money", "personalData", "migrations", "custom"];
/** Builds and fix rounds the everyday builder gets before the stronger one takes over. */
const TRIES = 2;

/**
 * `models.roles.builderHard`, for a card that needs it: a redesign, one that names files of
 * sign-in, money, personal data, a migration or the owner's own risk paths, or one the everyday builder didn't finish in two
 * tries. Undefined for any other card, and when the repo names no such model.
 */
export function hardBuilder(
  { config, filesInScope }: Pick<CardRunInput, "config" | "filesInScope">,
  card: { redesign: boolean; triesSoFar: number },
): RoleModel | undefined {
  const model = config.models?.roles?.builderHard;
  if (!model) return undefined;
  const globs = HARD_RISKS.flatMap((g) => config.riskPaths[g] ?? []);
  const isRisk = globs.length ? picomatch(globs, { dot: true }) : () => false;
  const hard =
    card.redesign ||
    card.triesSoFar >= TRIES ||
    filesInScope.some((f) => isRisk(f.replaceAll("\\", "/")));
  return hard ? model : undefined;
}
