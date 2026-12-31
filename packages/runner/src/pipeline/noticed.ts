import { join } from "node:path";

import { bugsPath, listedBugs, oneLine } from "./bugs-file.js";
import { emitSafely } from "./emit.js";
import { parkedNotes } from "./mark-done.js";
import { describeFinding } from "./pr-body.js";
import type { CardRunInput, PipelineDeps, Role, Verdict } from "./types.js";

/** How an agent marks what the owner hears of at once; everything else waits for them. */
const URGENT = /\[(?:crash|data loss)\]/i;

/**
 * The reviewer's proof that a change is safe, in the words its instructions give it. It is
 * in the run report, and there is nothing in it for the owner to decide.
 */
const PROOF = /^the change is safe because\b/i;

/** How much of the list an agent is shown: the newest, each cut to a line. */
const SHOWN = { lines: 40, chars: 240 };

/**
 * Tells what a card's agents noticed and left alone, each thing once: the builder's
 * "Parked" lines, and the review findings that don't hold the card. It goes in the bugs
 * file (`loop/bugs.ts`), where the owner decides.
 */
export function createNoticer(
  deps: Pick<PipelineDeps, "fs" | "emit">,
  input: Pick<CardRunInput, "cardId" | "cardPath" | "repoPath">,
  cwd: string,
) {
  const told = new Set<string>();
  const tell = (by: Role, text: string): void => {
    const line = oneLine(text);
    if (told.has(line)) return;
    told.add(line);
    emitSafely(deps.emit, {
      type: "noticed",
      cardId: input.cardId,
      by,
      text,
      ...(URGENT.test(text) ? { urgent: true } : {}),
    });
  };
  return {
    /** What is on the list, for a brief: cards side by side meet the same bug. */
    async known(): Promise<string> {
      const list = listedBugs(
        await deps.fs.readText(bugsPath(input.repoPath)).catch(() => undefined),
      );
      for (const line of list) told.add(line);
      if (list.length === 0) return "";
      return `\nThe owner's list has these already. Don't park or note them again, in other words either:\n${list
        .slice(-SHOWN.lines)
        .map((b) => `- ${b.slice(0, SHOWN.chars)}`)
        .join("\n")}`;
    },
    async parked(): Promise<void> {
      const card = await deps.fs
        .readText(join(cwd, input.cardPath))
        .catch(() => "");
      for (const line of parkedNotes(card)) tell("builder", line);
    },
    /** Only the last review's notes: an earlier one says the same in other words. */
    review({ findings }: Verdict, last: boolean): void {
      for (const f of findings) {
        if (f.severity !== "note" || PROOF.test(f.text)) continue;
        if (last || URGENT.test(f.text)) tell("reviewer", describeFinding(f));
      }
    },
  };
}
