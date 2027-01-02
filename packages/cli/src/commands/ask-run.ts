import {
  askRun,
  type GitRunner,
  type LoopCard,
  parseRunProcs,
  parseRunState,
  type RunState,
  scopesOverlap,
  type StateStore,
  configPath,
} from "@arynbht/operatari-runner";
import { join } from "node:path";

import { repoDir } from "../repo-dir.js";
import { discover, pickNamed } from "./pick-cards.js";
import { Refusal } from "./refusal.js";
import { loadConfig } from "./run-config.js";

/** What `operatari add` and `operatari finish` need: they only ask the run that is going. */
export interface AskEnv {
  fs: {
    listDir(path: string): Promise<string[]>;
    readText(path: string): Promise<string>;
  };
  git: GitRunner;
  store: StateStore;
  out(text: string): void;
  err(text: string): void;
  /** Is there a process with this pid? */
  alive(pid: number): boolean;
}

export interface AddFlags {
  /** Before the cards that wait, not after them. */
  now?: boolean;
  /** Actually ask. Without it, show what the cards would delay. */
  go?: boolean;
  base?: string;
}

/** The run going in this repo, or a refusal that says what to do instead. */
async function goingRun(env: AskEnv, repo: string): Promise<RunState> {
  const read = (name: string) =>
    env.store.readText(join(repo, ".operatari", name));
  const state = parseRunState(await read("run.json"));
  const runner = parseRunProcs(await read("run-procs.json"))?.runner;
  if (state?.status !== "running")
    throw new Refusal("no run is going here; start one with `operatari run`");
  if (!runner || !env.alive(runner.pid))
    throw new Refusal(
      "the run here ended without saying so; pick it up with `operatari run --resume --go` first",
    );
  return state;
}

const names = (ids: string[]): string => ids.join(", ") || "none";

/** When a card would start and what it would hold up, from where the run stands. */
export function delayLines(
  state: RunState,
  card: LoopCard,
  now: boolean,
): string[] {
  const id = card.cardId;
  const others = state.cards.filter((c) => c.card.cardId !== id);
  const idsOf = (cs: typeof others) => cs.map((c) => c.card.cardId);
  const open = others.filter((c) => c.status !== "done");
  const running = open.filter((c) => c.status === "running");
  const pending = open.filter((c) => c.status === "pending");
  const shares = (c: (typeof others)[number]) =>
    scopesOverlap(c.card.filesInScope, card.filesInScope);
  if (!now) {
    return open.length === 0
      ? [`${id}: starts right away; no other card is open`]
      : [
          `${id}: starts once the ${open.length} card(s) still open have finished (${names(idsOf(open))}); it delays none of them`,
        ];
  }
  const first = open.filter(
    (c) =>
      card.dependsOn?.includes(c.card.cardId) ||
      (c.status === "running" && shares(c)),
  );
  const free = Math.max(0, (state.lanes ?? 1) - running.length);
  const start =
    first.length > 0
      ? `starts after ${names(idsOf(first))}, which it needs or shares files with`
      : free > 0
        ? "starts right away, in a free lane"
        : "starts as soon as one of the cards being worked on ends";
  const blocked = pending.filter((c) => shares(c) && !first.includes(c));
  const pushed = pending.filter((c) => !blocked.includes(c));
  return [
    `${id}: ${start}`,
    ...(blocked.length > 0
      ? [
          `  delays ${names(idsOf(blocked))}: the same files, so each waits until ${id} has finished`,
        ]
      : []),
    ...(pushed.length > 0
      ? [
          `  takes a lane that ${pushed.length} waiting card(s) would otherwise get (${names(idsOf(pushed))})`,
        ]
      : []),
    ...(pending.length === 0 ? ["  delays no other card"] : []),
  ];
}

/** A card's state in the run, when that is a reason not to add it. */
function whyNotAdd(state: RunState, id: string): string | undefined {
  const c = state.cards.find((x) => x.card.cardId === id);
  if (!c || (c.status === "done" && c.outcome?.kind === "held"))
    return undefined;
  return c.status === "done"
    ? `${id} has finished in this run`
    : `${id} is in this run already`;
}

async function asked(env: AskEnv, act: () => Promise<void>): Promise<number> {
  try {
    await act();
    return 0;
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    env.err(`operatari: ${e.message}\n`);
    return e.code;
  }
}

/**
 * `operatari add <ids> [path] [--now] [--go]`: puts approved cards into the run that is
 * going, or tries a held one again from its card as it is now. Prints what they would
 * delay; only `--go` asks the run for them.
 */
export const runAdd = (
  ids: string,
  path: string,
  flags: AddFlags,
  env: AskEnv,
): Promise<number> =>
  asked(env, async () => {
    const repo = repoDir(path);
    const state = await goingRun(env, repo);
    const { integration = "develop" } = await loadConfig(
      env.fs,
      configPath(repo),
    ).catch((e: unknown) => {
      throw new Refusal((e as Error).message);
    });
    const base = flags.base ?? integration;
    const { all } = await discover(env, repo);
    const cards = await pickNamed({ git: env.git, repo, base }, all, ids);
    if (cards.length === 0) throw new Refusal("name the cards to add: T-1,T-2");
    for (const { cardId } of cards) {
      const why = whyNotAdd(state, cardId);
      if (why) throw new Refusal(why);
      if (!all.find((c) => c.card.cardId === cardId)?.approved)
        throw new Refusal(`${cardId} is not approved (Status is not ready)`);
    }
    const now = flags.now === true;
    env.out(`${cards.flatMap((c) => delayLines(state, c, now)).join("\n")}\n`);
    if (!flags.go) {
      env.out(
        `nothing added yet: --go adds ${cards.length === 1 ? "it" : "them"}${now ? "" : ", --now puts them before the cards that wait"}\n`,
      );
      return;
    }
    await askRun(env.store, repo, state.runId, {
      type: "add",
      cards,
      ...(now ? { now } : {}),
    });
    env.out("asked: the run takes it within a few seconds\n");
  });

/** `operatari finish [path]`: the run ends once the cards being worked on have. */
export const runFinish = (path: string, env: AskEnv): Promise<number> =>
  asked(env, async () => {
    const repo = repoDir(path);
    const state = await goingRun(env, repo);
    await askRun(env.store, repo, state.runId, { type: "finish" });
    const going = state.cards
      .filter((c) => c.status === "running")
      .map((c) => c.card.cardId);
    env.out(
      `asked: ${going.length > 0 ? `the run finishes ${names(going)}, then stops` : "nothing is being worked on, so the run stops in a few seconds"}. Carry on later with \`operatari run --resume --go\`\n`,
    );
  });
