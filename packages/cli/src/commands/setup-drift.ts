import { fileURLToPath } from "node:url";

import {
  type ProcessRunner,
  readSetup,
  type SetupGap,
} from "@arynbht/operatari-runner";

const CHECKOUT = fileURLToPath(new URL("../../../../", import.meta.url));

/** What no longer fits; empty when it can't be told, since this only ever advises. */
export async function readSetupGaps(
  proc: ProcessRunner,
  repo: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<SetupGap[]> {
  const read = await readSetup(proc, repo, {
    checkout: CHECKOUT,
    node: process.execPath,
    env,
  });
  return read.ok ? read.gaps : [];
}

export function setupLines(gaps: readonly SetupGap[]): string[] {
  if (gaps.length === 0) return [];
  return [
    "setup no longer fits the code (this stops nothing):",
    ...gaps.map((g) => `  ${g.say} (/setup ${g.part})`),
  ];
}
