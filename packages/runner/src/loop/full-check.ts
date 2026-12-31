import { runSteps } from "../pipeline/checks.js";
import {
  excludeLinkedDeps,
  linkDependencies,
  unlinkDependencies,
} from "../pipeline/link-deps.js";
import { worktreePath } from "../pipeline/worktree.js";
import type { RunContext } from "./run-context.js";
import type { CardState } from "./types.js";

/** Merges between two full checks, unless operatari.json `fullCheckEvery` says otherwise. */
export const FULL_CHECK_EVERY = 5;
const LIMIT_MS = 20 * 60_000;
/** Its worktree's name beside the cards', and its processes' in the machine's care. */
const PLACE = "full-check";

/** The merged code in a folder of its own, beside the cards' worktrees. */
function createPlace(ctx: RunContext) {
  const { deps, input, base, turns } = ctx;
  const { git, fs } = deps.pipeline;
  const at = worktreePath(input.repoPath, PLACE);

  const remove = async (): Promise<void> => {
    await unlinkDependencies(fs, at);
    await git.run(["worktree", "remove", "--force", at], input.repoPath);
    await git.run(["worktree", "prune"], input.repoPath);
  };

  /** The commit it holds, or why there is none. */
  const open = () =>
    turns.git(async (): Promise<{ sha: string } | { error: string }> => {
      await remove();
      const tip = await git.run(["rev-parse", base], input.repoPath);
      const sha = tip.stdout.trim();
      const add = await git.run(
        ["worktree", "add", "--detach", at, sha],
        input.repoPath,
      );
      if (add.code !== 0) return { error: add.stderr.trim().slice(0, 300) };
      const platform = input.platform ?? process.platform;
      const link = await linkDependencies(fs, input.repoPath, at, platform);
      if (link.status === "linked")
        await excludeLinkedDeps(fs, git, at, !!link.packages);
      return { sha };
    });

  return { at, open, remove: () => turns.git(remove) };
}

export type FullCheck = ReturnType<typeof createFullCheck>;

/**
 * Runs the repo's own full check (`commands.full`) on the merged code: a card is checked
 * for what it changes, so one that breaks a screen it never names passes on its own. It
 * goes beside the cards, in a worktree of its own, every few merges and once at the end.
 * A failure is told at once with the cards merged since the last pass, and holds nothing:
 * which card did it is for a person to say. It fails twice before it counts, because a
 * busy machine can fail a good check once. Never throws.
 */
export function createFullCheck(ctx: RunContext) {
  const { deps, input, state, care, emit, save, now } = ctx;
  const place = createPlace(ctx);
  const { commands, agentEnv, fullCheckEvery } = input.config;
  const argv = commands?.full ?? [];
  const every = fullCheckEvery ?? FULL_CHECK_EVERY;
  let going: Promise<void> | undefined;

  const check = async (): Promise<{ ok: boolean; tail: string }> => {
    const once = () =>
      runSteps(
        { proc: care.procFor(PLACE), env: deps.pipeline.env },
        { cwd: place.at, envPass: agentEnv?.pass, timeoutMs: LIMIT_MS },
        [...(commands?.setup ?? []), argv],
      );
    const first = await once();
    return first.ok || first.timedOut ? first : once();
  };

  const run = async (): Promise<void> => {
    const seen = state.fullCheck ?? { unchecked: [], suspects: [] };
    const cards = [...seen.unchecked];
    const from = now();
    emit({ type: "full-check", result: "started", cards });
    const opened = await place.open();
    if ("error" in opened) {
      emit({
        type: "full-check",
        result: "not-run",
        cards,
        detail: opened.error,
      });
      return;
    }
    const { sha } = opened;
    const r = await check();
    await place.remove();
    const suspects = [...seen.suspects, ...cards];
    const passed = r.ok ? sha : state.fullCheck?.passed;
    state.fullCheck = {
      unchecked: (state.fullCheck?.unchecked ?? []).slice(cards.length),
      suspects: r.ok ? [] : suspects,
      ...(passed ? { passed } : {}),
      last: { ok: r.ok, sha, minutes: (now() - from) / 60_000, tail: r.tail },
    };
    await save();
    await ctx.writeReport();
    emit(
      r.ok
        ? { type: "full-check", result: "passed", cards, sha }
        : {
            type: "full-check",
            result: "failed",
            cards: suspects,
            sha,
            ...(passed ? { passed } : {}),
            detail: r.tail,
          },
    );
  };

  const start = (): void => {
    going ??= run()
      .catch((e: unknown) =>
        emit({
          type: "full-check",
          result: "not-run",
          cards: [],
          detail: (e as Error).message,
        }),
      )
      .finally(() => (going = undefined));
  };

  const waiting = (): number => state.fullCheck?.unchecked.length ?? 0;

  return {
    /** Counts a merged card, and starts the check when enough have merged. */
    merged(cs: CardState): void {
      if (argv.length === 0) return;
      const { unchecked, ...rest } = state.fullCheck ?? {
        unchecked: [],
        suspects: [],
      };
      state.fullCheck = {
        ...rest,
        unchecked: [...unchecked, cs.card.cardId],
      };
      if (waiting() >= every) start();
    },
    /** Starts the check for whatever merged since the last one: nothing else is going on. */
    idle(): void {
      if (argv.length > 0 && waiting() > 0) start();
    },
    /** The last check of the run, once every card has ended. */
    async finish(): Promise<void> {
      await going;
      if (argv.length > 0 && waiting() > 0) await run().catch(() => undefined);
    },
  };
}
