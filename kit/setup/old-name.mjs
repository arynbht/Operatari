// The system was called Rachetari. A repo set up under that name keeps its settings file
// until /setup runs again and renames it (packages/runner/src/old-name.ts reads both).
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";

const FILE = "operatari.json";
const OLD_FILE = "rachetari.json";

/** The repo's settings file: the new name, or the old one where only that exists. */
export function configPath(dir) {
  const now = join(dir, FILE);
  const old = join(dir, OLD_FILE);
  return !existsSync(now) && existsSync(old) ? old : now;
}

/** Renames an old settings file; the line to report, or undefined when there is none. */
export function renameOldConfig(dir, { dryRun = false } = {}) {
  const from = configPath(dir);
  if (!from.endsWith(OLD_FILE)) return undefined;
  if (!dryRun) renameSync(from, join(dir, FILE));
  return `${OLD_FILE} ${dryRun ? "would be" : "was"} renamed ${FILE}: commit both changes together`;
}
