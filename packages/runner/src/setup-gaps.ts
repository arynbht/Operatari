import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { ProcessRunner } from "./pipeline/types.js";

/** One thing in the repo's setup that no longer fits its code (kit/setup/drift.mjs). */
export interface SetupGap {
  /** The `/setup` part that settles it. */
  part: string;
  ids: string[];
  say: string;
}

/** The gaps, or why they can't be told, which is not the same as having none. */
export type SetupRead =
  { ok: true; gaps: SetupGap[] } | { ok: false; reason: string };

export interface SetupReader {
  /** The Operatari checkout the caller runs from, whose kit comes before the installed one. */
  checkout: string;
  /** The Node to run it with. */
  node: string;
  env: Readonly<Record<string, string | undefined>>;
}

const TIMEOUT_MS = 30_000;

function script({ checkout, env }: SetupReader): string | undefined {
  const home = env.OPERATARI_KIT_TARGET ?? join(homedir(), ".claude");
  return [
    join(checkout, "kit", "setup", "drift.mjs"),
    join(home, "skills", "setup", "drift.mjs"),
  ].find((p) => existsSync(p));
}

const no = (reason: string): SetupRead => ({ ok: false, reason });

function printed(stdout: string): SetupRead {
  const { status, lines, found } = JSON.parse(stdout) as {
    status: string;
    lines?: string[];
    found: SetupGap[];
  };
  if (status === "ok") return { ok: true, gaps: found };
  return no(
    lines?.[0]?.replace(/\.$/, "") ?? "the project has no operatari.json yet",
  );
}

/** Compares the repo's setup with its code, with the kit's own script. It changes nothing. */
export async function readSetup(
  proc: ProcessRunner,
  repo: string,
  reader: SetupReader,
): Promise<SetupRead> {
  const file = script(reader);
  if (!file) return no("this machine's kit is missing, or too old to compare");
  try {
    const r = await proc.run({
      bin: reader.node,
      args: [file, repo, "--json"],
      cwd: repo,
      env: Object.fromEntries(
        Object.entries(reader.env).filter(
          (e): e is [string, string] => e[1] !== undefined,
        ),
      ),
      timeoutMs: TIMEOUT_MS,
    });
    if (r.timedOut) return no("comparing them took too long");
    if (r.stdout.trim()) return printed(r.stdout);
    const why = /^.*(?:Error|ENOENT).*$/m.exec(r.stderr)?.[0].trim();
    return no(`the comparison failed${why ? ` (${why})` : ""}`);
  } catch {
    return no("the comparison failed");
  }
}
