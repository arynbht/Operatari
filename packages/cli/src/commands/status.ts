import {
  livePath,
  parseRunProcs,
  parseRunState,
  readLive,
  type RunEvent,
  type RunState,
} from "@arynbht/operatari-runner";
import { join } from "node:path";

import { eventLine } from "./run-events.js";
import { repoDir } from "../repo-dir.js";

export interface StatusFlags {
  watch?: boolean;
  json?: boolean;
}

export interface StatusEnv {
  readText(path: string): Promise<string | undefined>;
  out(text: string): void;
  wait(ms: number): Promise<void>;
  /** Is there a process with this pid? */
  alive(pid: number): boolean;
}

type Logged = RunEvent & { t?: string };

function lastEvents(
  eventsText: string | undefined,
  runId: string,
): Map<string, Logged> {
  const last = new Map<string, Logged>();
  for (const line of (eventsText ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as Logged & { run?: string };
      if (e.run === runId && "cardId" in e) last.set(e.cardId, e);
    } catch {
      continue;
    }
  }
  return last;
}

function outcomeText(c: RunState["cards"][number]): string {
  const o = c.outcome;
  if (!o) return c.status === "pending" ? "waiting" : (c.step ?? "running");
  if (o.kind === "merged") return `merged ${o.sha.slice(0, 7)}`;
  if (o.kind === "pr-opened") return `PR ${o.url}`;
  if (o.kind === "held") return `HELD ${o.reason}`;
  return `stopped ${o.reason}`;
}

/**
 * One line per card of the current or last run (refit 4.20): id, where it is, the PR or
 * merge, cost, and its last event, from `.operatari/run.json` and `events.ndjson`.
 * `crashed` is the pid of its runner when that is gone without ending the run.
 */
export function statusText(
  state: RunState | undefined,
  eventsText: string | undefined,
  now: number,
  crashed?: number,
  liveText?: string,
): string {
  if (!state) return "no run yet (.operatari/run.json is missing)\n";
  const mins = Math.max(0, Math.round((now - state.startedAt) / 60_000));
  const status =
    crashed === undefined
      ? state.status
      : `crashed (its runner, pid ${crashed}, is gone; pick it up with operatari run --resume --go)`;
  const waiting = crashed === undefined ? state.waitingFor : undefined;
  const head = `run ${state.runId}: ${status}${state.stopReason ? ` (${state.stopReason})` : ""}, started ${mins} min ago, ${state.usage.cards} delivered, ${state.usage.reviewableLines} lines`;
  const last = lastEvents(eventsText, state.runId);
  const live =
    state.status === "running" && crashed === undefined
      ? readLive(liveText, state.runId)
      : new Map<string, never>();
  const rows = state.cards.map((c) => {
    const id = c.card.cardId;
    const cost = c.costUsd === undefined ? "" : `  $${c.costUsd.toFixed(2)}`;
    const e = last.get(id);
    const when = e?.t ? ` (${e.t.slice(11, 19)})` : "";
    const doing = live.get(id);
    if (doing)
      return `  ${id.padEnd(8)} ${c.card.gate.padEnd(9)} ${outcomeText(c)}${cost}  now: ${doing.text} (${doing.at.slice(11, 19)})`;
    const tail = e
      ? `  last: ${eventLine(e).replace(`${id}: `, "")}${when}`
      : "";
    return `  ${id.padEnd(8)} ${c.card.gate.padEnd(9)} ${outcomeText(c)}${cost}${tail}`;
  });
  const needs = waiting?.length
    ? [
        `waiting for your answer: ${waiting.join(", ")} (.operatari/questions.md)`,
      ]
    : [];
  const broken =
    state.fullCheck?.last?.ok === false
      ? [
          `the full check fails on the merged code; merged since it last passed: ${state.fullCheck.suspects.join(", ")} (.operatari/run-report.md)`,
        ]
      : [];
  return `${[head, ...needs, ...broken, ...rows].join("\n")}\n`;
}

/** `operatari status [path] [--watch]`. With --watch, redraws on change until the run ends. */
export async function runStatus(
  path: string,
  flags: StatusFlags,
  env: StatusEnv & { now(): number },
): Promise<number> {
  const dir = join(repoDir(path), ".operatari");
  const read = async () => {
    const state = parseRunState(await env.readText(join(dir, "run.json")));
    const events = await env.readText(join(dir, "events.ndjson"));
    const live = await env.readText(livePath(repoDir(path)));
    const runner = parseRunProcs(
      await env.readText(join(dir, "run-procs.json")),
    )?.runner;
    const crashed =
      state?.status === "running" && runner && !env.alive(runner.pid)
        ? runner.pid
        : undefined;
    return { state, events, crashed, live };
  };
  let shown = "";
  for (;;) {
    const { state, events, crashed, live } = await read();
    const text = flags.json
      ? `${JSON.stringify(state ? { ...state, ...(crashed === undefined ? {} : { crashed: true }) } : null, null, 2)}\n`
      : statusText(state, events, env.now(), crashed, live);
    if (text !== shown) {
      env.out(flags.watch && shown ? `\n${text}` : text);
      shown = text;
    }
    const going = state?.status === "running" && crashed === undefined;
    if (!flags.watch || !going) return 0;
    await env.wait(2_000);
  }
}
