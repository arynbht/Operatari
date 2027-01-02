import {
  failingLine,
  type ReadRemoteChecks,
} from "../pipeline/remote-checks.js";
import { mayRepush } from "./repush.js";
import type { LoopInput, RunState } from "./types.js";

/** Cards start and merge close together: one answer serves them all. */
const FRESH_MS = 60_000;

/**
 * Whether GitHub's checks fail on the branch this run merges into, in one line. Never
 * failing when nobody is asked: no reader, a run that only opens pull requests, or an
 * owner who said to go on (`goOnFailing`). A run once merged eight cards onto a branch
 * whose checks had failed since the first.
 */
export function createGithubWatch(
  read: ReadRemoteChecks | undefined,
  input: LoopInput,
  at: { base: string; integration: string; now: () => number },
  state: RunState,
): () => Promise<string | undefined> {
  const { base, integration, now } = at;
  const merges = mayRepush(base, integration) && input.config.deliver !== "pr";
  let last: { at: number; answer: Promise<string | undefined> } | undefined;
  const look = async (): Promise<string | undefined> => {
    const said = await read?.(input.repoPath, base);
    const line = said && failingLine(base, said);
    if (line) state.githubFails = line;
    else delete state.githubFails;
    return line;
  };
  return () => {
    if (!read || !merges || input.goOnFailing)
      return Promise.resolve(undefined);
    if (!last || now() - last.at >= FRESH_MS)
      last = { at: now(), answer: look() };
    return last.answer;
  };
}
