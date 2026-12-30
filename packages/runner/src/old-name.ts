// The system was called Rachetari. A repo set up under that name keeps working: its
// settings file is still read, and its run records move to the new folder once.
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const STATE = ".operatari";
const OLD_STATE = ".rachetari";

/** The repo's settings file: `operatari.json`, or `rachetari.json` where only that exists. */
export function configPath(repo: string): string {
  const now = join(repo, "operatari.json");
  const old = join(repo, "rachetari.json");
  return !existsSync(now) && existsSync(old) ? old : now;
}

/**
 * Moves `.rachetari/` (run records, questions, reports) to `.operatari/`, once. Nothing is
 * merged or overwritten. Returns why it couldn't, with the folder left where it was.
 */
export function adoptOldState(repo: string): string | undefined {
  const [from, to] = [join(repo, OLD_STATE), join(repo, STATE)];
  if (existsSync(to) || !existsSync(from)) return undefined;
  try {
    renameSync(from, to);
    // The repo's .gitignore may still name only the old folder: this keeps the records out of git.
    const ignore = join(to, ".gitignore");
    if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
    return undefined;
  } catch (e) {
    return `can't move ${from} to ${to}: ${(e as Error).message}. Stop any run or desktop app still using it, then try again`;
  }
}

/** This machine's folder: `OPERATARI_HOME`, else `~/.operatari`, else the old one where only that exists. */
export function machineHome(
  env: Record<string, string | undefined>,
  home = homedir(),
): string {
  const set = env["OPERATARI_HOME"] ?? env["RACHETARI_HOME"];
  if (set) return set;
  const [now, old] = [join(home, STATE), join(home, OLD_STATE)];
  return !existsSync(now) && existsSync(old) ? old : now;
}
