import { join } from "node:path";

import { emitSafely } from "./emit.js";
import { parkedNotes } from "./mark-done.js";
import { describeFinding } from "./pr-body.js";
import type { CardRunInput, PipelineDeps, Role, Verdict } from "./types.js";

/** How an agent marks what the owner hears of at once; everything else waits for them. */
const URGENT = /\[(?:crash|data loss)\]/i;

/**
 * Tells what a card's agents noticed and left alone, each thing once: the builder's
 * "Parked" lines, and the review findings that don't hold the card. It goes in the bugs
 * file (`loop/bugs.ts`), where the owner decides.
 */
export function createNoticer(
  deps: Pick<PipelineDeps, "fs" | "emit">,
  input: Pick<CardRunInput, "cardId" | "cardPath">,
  cwd: string,
) {
  const told = new Set<string>();
  const tell = (by: Role, text: string): void => {
    if (told.has(text)) return;
    told.add(text);
    emitSafely(deps.emit, {
      type: "noticed",
      cardId: input.cardId,
      by,
      text,
      ...(URGENT.test(text) ? { urgent: true } : {}),
    });
  };
  return {
    async parked(): Promise<void> {
      const card = await deps.fs
        .readText(join(cwd, input.cardPath))
        .catch(() => "");
      for (const line of parkedNotes(card)) tell("builder", line);
    },
    /** Only the last review's notes: an earlier one says the same in other words. */
    review({ findings }: Verdict, last: boolean): void {
      for (const f of findings)
        if (f.severity === "note" && (last || URGENT.test(f.text)))
          tell("reviewer", describeFinding(f));
    },
  };
}
