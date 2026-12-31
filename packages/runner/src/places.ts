import { homedir } from "node:os";
import { join } from "node:path";

/** The repo's settings file. */
export const configPath = (repo: string): string =>
  join(repo, "operatari.json");

/** This machine's folder: `OPERATARI_HOME`, else `~/.operatari`. */
export const machineHome = (
  env: Record<string, string | undefined>,
  home = homedir(),
): string => env["OPERATARI_HOME"] ?? join(home, ".operatari");
