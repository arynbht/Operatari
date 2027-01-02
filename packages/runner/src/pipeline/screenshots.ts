import { buildAgentEnv } from "../preflight/agent-env.js";
import { emitSafely } from "./emit.js";
import type {
  CardRunInput,
  CardRunResult,
  HeldReason,
  Outcome,
  PipelineDeps,
} from "./types.js";

const LIMIT_MS = 5 * 60_000;

/** Where a card's pictures are kept: on this machine only, never in git. */
export const shotsDir = (repoPath: string, cardId: string): string =>
  `${repoPath}/.operatari/shots/${cardId}`;

/** Holds with built work to look at. The rest have none, or are retried and end again. */
const WORTH_SEEING: ReadonlySet<HeldReason> = new Set<HeldReason>([
  "builder-question",
  "stop-and-ask",
  "out-of-scope",
  "checks-failed-twice",
  "review-blocked",
  "integration-checks-failed",
]);

const worthSeeing = (o: Outcome): boolean =>
  o.kind === "merged" ||
  o.kind === "pr-opened" ||
  (o.kind === "held" && WORTH_SEEING.has(o.reason));

/** `saved`, `off` when the repo takes none, or what went wrong. */
export type Pictures = "saved" | "off" | { failed: string };

/** Runs the repo's screenshots command into `dir`. Never throws. */
export async function savePictures(
  deps: PipelineDeps,
  input: CardRunInput,
  cwd: string,
  dir: string,
  sha: string,
): Promise<Pictures> {
  const [bin, ...args] = input.config.commands?.screenshots ?? [];
  if (!bin || !deps.fs.writeText) return "off";
  const failed = (why: string): Pictures => {
    emitSafely(deps.emit, {
      type: "note",
      cardId: input.cardId,
      detail: `screenshots ${why}`,
    });
    return { failed: why };
  };
  try {
    const taken = { at: deps.now(), sha };
    await deps.fs.writeText(`${dir}/taken.json`, `${JSON.stringify(taken)}\n`);
    const r = await deps.proc.run({
      bin,
      args,
      cwd,
      env: {
        ...buildAgentEnv(deps.env, { pass: input.config.agentEnv?.pass }),
        OPERATARI_SHOTS_DIR: dir,
        OPERATARI_CARD_ID: input.cardId,
        // A repo's own command may still read the old names.
        RACHETARI_SHOTS_DIR: dir,
        RACHETARI_CARD_ID: input.cardId,
      },
      timeoutMs: LIMIT_MS,
    });
    if (r.code === 0 && !r.timedOut) return "saved";
    return failed(
      r.timedOut
        ? "stopped after 5 minutes"
        : `failed: ${r.stderr.trim().slice(-300)}`,
    );
  } catch (e) {
    return failed(`failed: ${(e as Error).message}`);
  }
}

/**
 * Runs operatari.json `commands.screenshots`, when a repo has turned it on, once a card
 * has ended. The command saves its pictures in `OPERATARI_SHOTS_DIR`; `taken.json` beside
 * them says when and of which commit, so older pictures can be told apart. A picture is
 * a help and not a check: whatever goes wrong is a note, and the result is unchanged.
 */
export async function takeScreenshots(
  deps: PipelineDeps,
  input: CardRunInput,
  cwd: string,
  result: CardRunResult,
): Promise<CardRunResult> {
  if (!input.config.commands?.screenshots?.[0] || !worthSeeing(result.outcome))
    return result;
  const head = await deps.git.run(["rev-parse", "HEAD"], cwd);
  const dir = shotsDir(input.repoPath, input.cardId);
  if (!deps.fs.writeText) return result;
  await savePictures(deps, input, cwd, dir, head.stdout.trim());
  return { ...result, endedAt: deps.now() };
}
