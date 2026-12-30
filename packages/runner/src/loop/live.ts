import { join } from "node:path";

import type { RunEvent } from "../pipeline/types.js";
import type { StateStore } from "./types.js";

/** What a card's agent is doing at this moment. */
export interface CardLive {
  text: string;
  /** ISO time it started doing it. */
  at: string;
}

export const livePath = (repoPath: string): string =>
  join(repoPath, ".operatari", "live.json");

/**
 * `.operatari/live.json`: what each card's agent is doing now, for the shell and `status`.
 * It is written over each time, not added to: hundreds of small steps would push a run's
 * real events out of the part of the log the shell reads.
 */
export function createLive(o: {
  store: StateStore;
  repoPath: string;
  runId: string;
  now: () => number;
}) {
  const path = livePath(o.repoPath);
  const cards = new Map<string, CardLive>();
  let writing: Promise<void> | undefined;
  let again = false;

  const write = async (): Promise<void> => {
    do {
      again = false;
      const live = { v: 1, run: o.runId, cards: Object.fromEntries(cards) };
      await o.store
        .writeAtomic(path, `${JSON.stringify(live)}\n`)
        .catch(() => undefined);
    } while (again);
    writing = undefined;
  };
  const changed = (): void => {
    if (writing) again = true;
    else writing = write();
  };

  return {
    event(e: RunEvent): void {
      if (e.type === "agent-doing") {
        cards.set(e.cardId, {
          text: e.text,
          at: new Date(o.now()).toISOString(),
        });
        changed();
      } else if (
        e.type === "card-started" ||
        (e.type === "agent-finished" && cards.has(e.cardId))
      ) {
        cards.delete(e.cardId);
        changed();
      }
    },
    flush: async (): Promise<void> => writing,
  };
}

/** What each card of this run is doing, from the file's text; empty when it isn't usable. */
export function readLive(
  text: string | undefined,
  runId: string,
): Map<string, CardLive> {
  try {
    const live = JSON.parse(text ?? "") as {
      run?: string;
      cards?: Record<string, CardLive>;
    };
    if (live.run !== runId) return new Map();
    return new Map(
      Object.entries(live.cards ?? {}).filter(
        ([, c]) => typeof c.text === "string" && typeof c.at === "string",
      ),
    );
  } catch {
    return new Map();
  }
}
