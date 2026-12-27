import { join } from "node:path";

import type { RunEvent } from "../pipeline/types.js";
import type { StateStore } from "./types.js";

export const bugsPath = (repoPath: string): string =>
  join(repoPath, ".rachetari", "bugs.md");

const HEAD = `# Bugs and leftovers

What the agents noticed and left alone. After each "Decision:" write fix, keep or drop,
then run \`/card bugs\` in Claude Code: it drafts a card for the fixes, keeps the rest in
BACKLOG.md, and takes what you decided off this list.

`;

/** One line however it was written, and never longer than anyone would read. */
const oneLine = (text: string): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 700 ? `${line.slice(0, 699)}…` : line;
};

/** The things on the list that have no decision yet, as they are written there. */
export const undecidedBugs = (text: string | undefined): string[] =>
  [
    ...(text ?? "").matchAll(
      /^- (\[[^\]\n]*\] [^\n]*?)\r?\n[ \t]+Decision:[ \t]*\r?$/gm,
    ),
  ].map((m) => m[1] ?? "");

/**
 * Keeps `.rachetari/bugs.md`, on this machine only. It is only ever added to, so it
 * outlives the run and can't undo what the owner is writing in it; what is on the list
 * already is not added again.
 */
export function createBugList(o: {
  store: StateStore;
  repoPath: string;
  now: () => number;
}) {
  const path = bugsPath(o.repoPath);
  let queue: Promise<void> = Promise.resolve();
  return {
    event(e: RunEvent): void {
      if (e.type !== "noticed") return;
      const day = new Date(o.now()).toISOString().slice(0, 10);
      const text = oneLine(e.text);
      const add = async (): Promise<void> => {
        const before = await o.store.readText(path);
        if (before?.includes(`] ${text}`)) return;
        const line = `- [${e.cardId}, ${e.by}, ${day}] ${text}\n  Decision:\n`;
        await o.store.appendText?.(path, `${before ? "" : HEAD}${line}`);
      };
      queue = queue.then(add).catch(() => undefined);
    },
    /** Resolves once everything noticed so far is written. */
    flush: () => queue,
  };
}
