import type { LoopCard, RunState, StateStore } from "./types.js";

/**
 * What the owner asks of a run that is going: more cards (`now` puts them before the ones
 * waiting; without it they start after those have finished), or to finish the cards being
 * worked on and stop; the shell also tells it that an answer is ready. One line of JSON each in `.rachetari/requests.ndjson`, only ever
 * added to, so the command that asks and the run that reads can't undo each other.
 */
export type RunRequest =
  | { type: "add"; cards: LoopCard[]; now?: boolean }
  | { type: "finish" }
  /** The answer in `questions.md` under this card is whole, so there is no need to wait. */
  | { type: "answered"; cardId: string };

export const requestsPath = (repoPath: string): string =>
  `${repoPath}/.rachetari/requests.ndjson`;

export async function askRun(
  store: StateStore,
  repoPath: string,
  runId: string,
  request: RunRequest,
): Promise<void> {
  if (!store.appendText) throw new Error("this store can't take requests");
  await store.appendText(
    requestsPath(repoPath),
    `${JSON.stringify({ run: runId, ...request })}\n`,
  );
}

const isCard = (c: unknown): c is LoopCard => {
  const card = c as Partial<LoopCard> | null;
  return (
    typeof card?.cardId === "string" &&
    typeof card.cardPath === "string" &&
    typeof card.cardText === "string" &&
    Array.isArray(card.filesInScope) &&
    (card.gate === "low" || card.gate === "needs-you")
  );
};

function parseRequest(line: string, runId: string): RunRequest | undefined {
  try {
    const r = JSON.parse(line) as RunRequest & { run?: string };
    if (r.run !== runId) return undefined;
    if (r.type === "finish") return { type: "finish" };
    if (r.type === "answered" && typeof r.cardId === "string")
      return { type: "answered", cardId: r.cardId };
    if (r.type !== "add" || !Array.isArray(r.cards)) return undefined;
    return {
      type: "add",
      cards: r.cards.filter(isCard),
      ...(r.now === true ? { now: true } : {}),
    };
  } catch {
    return undefined;
  }
}

/** This run's requests it has not read yet; counts them as read in `state`. */
export function newRequests(
  text: string | undefined,
  state: RunState,
): RunRequest[] {
  // A last line without its end is still being written: it is read next time.
  const lines = (text ?? "").split("\n").slice(0, -1);
  const fresh = lines.slice(state.requestsRead ?? 0);
  if (fresh.length > 0) state.requestsRead = lines.length;
  return fresh.flatMap((l) => parseRequest(l, state.runId) ?? []);
}
