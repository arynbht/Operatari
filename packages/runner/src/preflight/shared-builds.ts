import { join } from "node:path";

import type { CheckCommands } from "../pipeline/types.js";

/**
 * The run's environment, with one cargo build folder for every card. A card's worktree
 * starts with no `target`, so without this each card compiles every crate again: minutes
 * of work and gigabytes of disk. The owner's own CARGO_TARGET_DIR wins.
 */
export function withSharedBuilds(
  env: Readonly<Record<string, string | undefined>>,
  run: {
    repoPath: string;
    config: { commands?: Partial<CheckCommands> | undefined };
  },
): Readonly<Record<string, string | undefined>> {
  const { lint, typecheck, tests, also = [] } = run.config.commands ?? {};
  const usesCargo = [lint, typecheck, tests, ...also.map((a) => a.run)].some(
    (argv) => argv?.[0] === "cargo",
  );
  if (!usesCargo || env["CARGO_TARGET_DIR"]) return env;
  return {
    ...env,
    CARGO_TARGET_DIR: join(run.repoPath, ".operatari", "cargo-target"),
  };
}
