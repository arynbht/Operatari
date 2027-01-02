import { join } from "node:path";

import type { Outcome, RunEvent, TokenUsage } from "../pipeline/types.js";
import { createBugList } from "./bugs.js";
import { createLive } from "./live.js";
import type { CardState, StateStore } from "./types.js";

/**
 * Local records of a run (refit 4.19), kept on this machine under `.operatari/` and
 * never committed: a line per committed record would put the same file in every PR
 * branch, and GitHub's merge button ignores `merge=union`, so PRs would conflict.
 * - `events.ndjson`: every runner event with its time, the audit log and the status feed.
 * - `metrics/cards.ndjson`: one line per delivered card, in `metrics/README.md`'s
 *   format v1, so `node scripts/report-week.mjs --metrics .operatari/metrics` reads it.
 * - `bugs.md`: what agents noticed and left alone, for the owner (`bugs.ts`).
 */
export interface RunRecords {
  event(e: RunEvent): void;
  delivered(cs: CardState): void;
  /** Resolves once every line queued so far is written. */
  flush(): Promise<void>;
}

interface Tally {
  start?: number;
  agents: Record<string, { usd: number; tokens: TokenUsage; model?: string }>;
  checks: string[];
  verdict?: "pass" | "block";
}

export function recordPaths(repoPath: string): {
  events: string;
  cards: string;
} {
  const dir = join(repoPath, ".operatari");
  return {
    events: join(dir, "events.ndjson"),
    cards: join(dir, "metrics", "cards.ndjson"),
  };
}

function prNumber(o: Outcome | undefined): number | null {
  if (o?.kind !== "pr-opened") return null;
  const m = /\/pull\/(\d+)/.exec(o.url);
  return m?.[1] ? Number(m[1]) : null;
}

const addTokens = (a: TokenUsage | undefined, b: TokenUsage): TokenUsage => ({
  input: (a?.input ?? 0) + b.input,
  output: (a?.output ?? 0) + b.output,
  cacheRead: (a?.cacheRead ?? 0) + b.cacheRead,
  cacheCreation: (a?.cacheCreation ?? 0) + b.cacheCreation,
});

/** With the names `claude` prints, as `metrics/README.md` asks. */
const usageOf = (t: TokenUsage) => ({
  input_tokens: t.input,
  output_tokens: t.output,
  cache_read_input_tokens: t.cacheRead,
  cache_creation_input_tokens: t.cacheCreation,
});

export function createRecords(o: {
  store: StateStore;
  repoPath: string;
  runId: string;
  now: () => number;
}): RunRecords {
  const paths = recordPaths(o.repoPath);
  const bugs = createBugList(o);
  const live = createLive(o);
  const tallies = new Map<string, Tally>();
  let queue: Promise<void> = Promise.resolve();
  const iso = (t: number) => new Date(t).toISOString();
  const append = (path: string, line: object): void => {
    const write = o.store.appendText?.bind(o.store);
    if (!write) return;
    queue = queue
      .then(() => write(path, `${JSON.stringify(line)}\n`))
      .catch(() => undefined);
  };
  const tally = (cardId: string): Tally => {
    let t = tallies.get(cardId);
    if (!t) {
      t = { agents: {}, checks: [] };
      tallies.set(cardId, t);
    }
    return t;
  };

  return {
    event(e) {
      live.event(e);
      if (e.type === "agent-doing") return;
      bugs.event(e);
      append(paths.events, { t: iso(o.now()), run: o.runId, ...e });
      if (!("cardId" in e) || e.cardId === undefined) return;
      const t = tally(e.cardId);
      if (e.type === "card-started") t.start ??= o.now();
      if (e.type === "agent-finished" || e.type === "said") {
        const role = e.type === "said" ? "narrator" : e.role;
        const was = t.agents[role];
        t.agents[role] = {
          ...(e.model ? { model: e.model } : {}),
          usd: (was?.usd ?? 0) + e.costUsd,
          tokens: addTokens(was?.tokens, e.tokens),
        };
      }
      if (e.type === "check-finished")
        t.checks.push(
          e.ok ? "checks: ok" : `checks failed: ${e.failed.join(", ")}`,
        );
      if (e.type === "verdict") t.verdict = e.approved ? "pass" : "block";
    },
    delivered(cs) {
      const t = tally(cs.card.cardId);
      const agentSum = Object.values(t.agents).reduce((a, b) => a + b.usd, 0);
      const end = o.now();
      append(paths.cards, {
        v: 1,
        kind: "card",
        id: cs.card.cardId,
        pr: prNumber(cs.outcome),
        start: t.start === undefined ? null : iso(t.start),
        end: iso(end),
        mine: null,
        cost_usd: cs.costUsd ?? (agentSum || null),
        agents: Object.fromEntries(
          Object.entries(t.agents).map(([role, { usd, tokens, model }]) => [
            role,
            { cost_usd: usd, usage: usageOf(tokens), model: model ?? null },
          ]),
        ),
        files: null,
        lines: cs.lines ?? null,
        reviewable_lines: null,
        ci_minutes: null,
        checks: t.checks,
        fix_rounds: cs.fixRounds ?? 0,
        helped: cs.helped ?? false,
        verdict: t.verdict ?? null,
        outcome: cs.outcome?.kind ?? null,
        run: o.runId,
        recorded: iso(end),
      });
    },
    flush: async () => {
      await Promise.all([queue, bugs.flush(), live.flush()]);
    },
  };
}
