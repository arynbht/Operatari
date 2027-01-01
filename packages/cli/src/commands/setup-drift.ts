import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { ProcessRunner } from "@arynbht/operatari-runner";

/** One thing in the repo's setup that no longer fits its code (kit/setup/drift.mjs). */
export interface SetupGap {
  /** The `/setup` part that settles it. */
  part: string;
  ids: string[];
  say: string;
}

const TIMEOUT_MS = 30_000;

/** The kit's comparison: in the checkout this command was built from, or as installed. */
function script(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const home = env.OPERATARI_KIT_TARGET ?? join(homedir(), ".claude");
  return [
    fileURLToPath(new URL("../../../../kit/setup/drift.mjs", import.meta.url)),
    join(home, "skills", "setup", "drift.mjs"),
  ].find((p) => existsSync(p));
}

/** What no longer fits; empty when it can't be told, since this only ever advises. */
export async function readSetupGaps(
  proc: ProcessRunner,
  repo: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<SetupGap[]> {
  const file = script(env);
  if (!file) return [];
  try {
    const r = await proc.run({
      bin: process.execPath,
      args: [file, repo, "--json"],
      cwd: repo,
      env: Object.fromEntries(
        Object.entries(env).filter(
          (e): e is [string, string] => e[1] !== undefined,
        ),
      ),
      timeoutMs: TIMEOUT_MS,
    });
    return (JSON.parse(r.stdout) as { found?: SetupGap[] }).found ?? [];
  } catch {
    return [];
  }
}

export function setupLines(gaps: readonly SetupGap[]): string[] {
  if (gaps.length === 0) return [];
  return [
    "setup no longer fits the code (this stops nothing):",
    ...gaps.map((g) => `  ${g.say} (/setup ${g.part})`),
  ];
}
