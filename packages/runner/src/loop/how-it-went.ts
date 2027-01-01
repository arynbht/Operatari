import type { RunEvent } from "../pipeline/types.js";
import { delivered } from "./loop-helpers.js";
import type { RunState, StepIn } from "./types.js";

/**
 * Notes that a person had to act for the run to go on, and which cards that helped: the
 * one it was about, or for a restart every card that had not finished.
 */
export function stepIn(state: RunState, at: number, how: StepIn): void {
  state.steppedIn = [...(state.steppedIn ?? []), { at, ...how }];
  for (const c of state.cards)
    if (
      how.cardId === undefined
        ? how.how === "restart" && c.status !== "done"
        : c.card.cardId === how.cardId
    )
      c.helped = true;
}

/** Adds an agent's cost to the model that ran it. */
export function countModel(state: RunState, e: RunEvent): void {
  if ((e.type !== "agent-finished" && e.type !== "said") || !e.model) return;
  state.models ??= {};
  const was = state.models[e.model] ?? { runs: 0, usd: 0 };
  state.models[e.model] = { runs: was.runs + 1, usd: was.usd + e.costUsd };
}

const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;

/** Nothing when every lane was full for as long as there were cards. */
function emptyLanes({
  busy = 0,
  others = 0,
}: RunState["emptyMs"] = {}): string[] {
  if (busy + others < 60_000) return [];
  return [
    `- A lane stood empty with cards left: ${minutes(busy + others)} (this computer was busy ${minutes(busy)}, the cards left had to wait for others ${minutes(others)})`,
  ];
}

const times = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The report's numbers for judging a run: what finished alone, what it took, what it cost. */
export function howItWent(state: RunState): string {
  const total = state.cards.length;
  const done = state.cards.filter((c) => delivered(c.outcome));
  const alone = done.filter((c) => !c.helped).length;
  const steps = state.steppedIn ?? [];
  const kinds = (["answer", "restart", "retry", "stop"] as const).flatMap(
    (k) => {
      const n = steps.filter((s) => s.how === k).length;
      return n ? [times(n, k)] : [];
    },
  );
  const models = Object.entries(state.models ?? {}).sort(
    ([, a], [, b]) => b.usd - a.usd,
  );
  return [
    "## How it went",
    `- Finished with nobody stepping in: ${alone} of ${total} (${total ? Math.round((alone / total) * 100) : 0}%)`,
    `- Someone stepped in: ${times(steps.length, "time")}${kinds.length ? ` (${kinds.join(", ")})` : ""}`,
    ...(state.workedMs === undefined
      ? []
      : [`- Working time: ${minutes(state.workedMs)}`]),
    ...emptyLanes(state.emptyMs),
    ...(models.length
      ? [
          `- By model: ${models.map(([m, { runs, usd }]) => `${m} $${usd.toFixed(2)} (${times(runs, "run")})`).join(", ")}`,
        ]
      : []),
  ].join("\n");
}
