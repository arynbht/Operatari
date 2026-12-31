import type { GitRunner } from "../preflight/types.js";
import { commitLeftovers } from "./leftovers.js";
import type { Outcome } from "./types.js";

/**
 * Merges the newest base into the card's worktree: `origin/<base>`, or the local branch
 * when origin can't be reached. With `ontoLocal` the card is about to be merged into the
 * local base, so what that has and origin lacks (a merge whose push failed) comes in too,
 * and the checks see the tree that will really exist. Returns the hold on a conflict.
 */
export async function mergeBaseIn(
  git: GitRunner,
  at: { cwd: string; base: string; ontoLocal: boolean },
): Promise<Outcome | undefined> {
  const { cwd, base } = at;
  const merge = async (target: string): Promise<Outcome | undefined> => {
    const merged = await git.run(["merge", "--no-edit", target], cwd);
    if (merged.code === 0) return undefined;
    await git.run(["merge", "--abort"], cwd);
    return {
      kind: "held",
      reason: "merge-conflict",
      detail: merged.stdout.trim().slice(0, 300),
    };
  };
  const fetched = await git.run(["fetch", "origin", base], cwd);
  const conflict = await merge(fetched.code === 0 ? `origin/${base}` : base);
  if (conflict || !at.ontoLocal) return conflict;
  const has = await git.run(["merge-base", "--is-ancestor", base, "HEAD"], cwd);
  return has.code === 0 ? undefined : merge(base);
}

/** Files git still calls unmerged; empty when no merge is waiting. */
async function unmerged(git: GitRunner, cwd: string): Promise<string[]> {
  const r = await git.run(["diff", "--name-only", "--diff-filter=U"], cwd);
  return r.code === 0 ? r.stdout.split(/\r?\n/).filter(Boolean) : [];
}

/**
 * Brings the branch a held card carries on from up to the newest base, so the card never
 * has to ask for code that merged while it waited. A merge that conflicts is left open
 * for the builder, who knows what the card means to do; its files are returned. One that
 * fails for another reason is undone, and delivery merges the base in again anyway.
 */
export async function catchUp(
  git: GitRunner,
  at: { cwd: string; base: string; cardId: string; ontoLocal: boolean },
): Promise<string[]> {
  const { cwd, base } = at;
  const open = await unmerged(git, cwd);
  if (open.length > 0) return open;
  const fetched = await git.run(["fetch", "origin", base], cwd);
  const targets = [
    ...(fetched.code === 0 ? [`origin/${base}`] : []),
    ...(at.ontoLocal || fetched.code !== 0 ? [base] : []),
  ];
  for (const target of targets) {
    const has = await git.run(
      ["merge-base", "--is-ancestor", target, "HEAD"],
      cwd,
    );
    if (has.code === 0) continue;
    // A merge refuses to touch a file with unsaved changes, so what the builder left is saved.
    const saved = `card ${at.cardId}: work kept while held`;
    if (await commitLeftovers(git, cwd, saved)) return [];
    const merged = await git.run(["merge", "--no-edit", target], cwd);
    if (merged.code === 0) continue;
    const files = await unmerged(git, cwd);
    if (files.length > 0) return files;
    await git.run(["merge", "--abort"], cwd);
    return [];
  }
  return [];
}

/** The hold for a card whose builder committed git's conflict marks; undefined when none are left. */
export async function conflictMarks(
  git: GitRunner,
  cwd: string,
  files: string[] | undefined,
): Promise<Outcome | undefined> {
  if (!files?.length) return undefined;
  const r = await git.run(
    ["grep", "-l", "-E", "^(<<<<<<<|>>>>>>>) ", "HEAD", "--", ...files],
    cwd,
  );
  if (r.code !== 0) return undefined;
  const left = r.stdout.trim().replaceAll("HEAD:", "").split(/\r?\n/);
  return {
    kind: "held",
    reason: "merge-conflict",
    detail: `the builder left conflict marks in ${left.join(", ")}`,
  };
}
