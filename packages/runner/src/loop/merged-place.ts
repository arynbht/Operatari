import {
  excludeLinkedDeps,
  linkDependencies,
  unlinkDependencies,
} from "../pipeline/link-deps.js";
import { worktreePath } from "../pipeline/worktree.js";
import type { RunContext } from "./run-context.js";

/** What a place holds: its commit, and the branches that could not be put in it. */
export type Opened = { sha: string; left: string[] } | { error: string };

/**
 * The merged code in a folder of its own, beside the cards' worktrees. `also` names
 * branches to merge into it, there only: no branch moves, and the folder is thrown away.
 */
export function mergedPlace(ctx: RunContext, name: string) {
  const { deps, input, base, turns } = ctx;
  const { git, fs } = deps.pipeline;
  const at = worktreePath(input.repoPath, name);

  const remove = async (): Promise<void> => {
    await unlinkDependencies(fs, at);
    await git.run(["worktree", "remove", "--force", at], input.repoPath);
    await git.run(["worktree", "prune"], input.repoPath);
  };

  const addAll = async (branches: readonly string[]): Promise<string[]> => {
    const left: string[] = [];
    for (const branch of branches) {
      const r = await git.run(["merge", "--no-edit", branch], at);
      if (r.code === 0) continue;
      await git.run(["merge", "--abort"], at);
      left.push(branch);
    }
    return left;
  };

  const open = (also: readonly string[] = []): Promise<Opened> =>
    turns.git(async () => {
      await remove();
      const tip = await git.run(["rev-parse", base], input.repoPath);
      const sha = tip.stdout.trim();
      const add = await git.run(
        ["worktree", "add", "--detach", at, sha],
        input.repoPath,
      );
      if (add.code !== 0) return { error: add.stderr.trim().slice(0, 300) };
      const left = await addAll(also);
      const platform = input.platform ?? process.platform;
      const link = await linkDependencies(fs, input.repoPath, at, platform);
      if (link.status === "linked")
        await excludeLinkedDeps(fs, git, at, !!link.packages);
      return { sha, left };
    });

  return { at, open, remove: () => turns.git(remove) };
}
