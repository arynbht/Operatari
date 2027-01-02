import type { createCardAgents } from "./card-agents.js";
import { unnamedBrief, unnamedFiles } from "./card-checks.js";
import { diffBase } from "./diff-base.js";
import { emitSafely } from "./emit.js";
import {
  diffSize,
  fastLaneGate,
  LEFT_FAST_LANE,
  sizedReviewer,
} from "./fast-lane.js";
import { held } from "./hold-class.js";
import { brokenFix, lookAt } from "./look.js";
import type { createNoticer } from "./noticed.js";
import { describeFinding } from "./pr-body.js";
import { parseVerdict } from "./review.js";
import type { cardHelp, SkillsAs } from "./skills.js";
import type {
  CardRunInput,
  Finding,
  FixRoundKind,
  Gate,
  Outcome,
  PipelineDeps,
  Role,
  RoleModel,
  Verdict,
} from "./types.js";

/** Fix rounds a card's reviews may ask for; the review after the last one decides. */
const REVIEW_FIXES = 2;

/** What earlier reviews blocked on, for the next one, which still reads the whole diff. */
const earlierFindings = (earlier: string[]): string =>
  earlier.length === 0
    ? ""
    : `\nEarlier reviews of this card blocked on the findings below. Check that each is fixed, then review the whole diff as you would any other: a fix can break something else.\n${earlier.join("\n")}`;

const notUndone = (earlier: string[]): string =>
  earlier.length === 0
    ? ""
    : `\nAn earlier round fixed these, so don't undo it:\n${earlier.join("\n")}`;

/** What the judging of one card shares with its building. */
export interface JudgeContext extends Pick<
  ReturnType<typeof createCardAgents>,
  "agent" | "agentStop"
> {
  deps: PipelineDeps;
  input: CardRunInput;
  cwd: string;
  base: string;
  /** The notes for the owner; a review replaces the last one's. */
  notes: string[];
  help: ReturnType<typeof cardHelp>;
  noticed: ReturnType<typeof createNoticer>;
  head(): Promise<string>;
  brief(
    role: Role,
    as: SkillsAs,
    extra: string,
    against: string,
  ): Promise<string>;
  fixRound(kind: FixRoundKind, why: string): Promise<Outcome | undefined>;
}

type Judged = { sha: string } | { outcome: Outcome };

/** One commit read by a fresh reviewer: its verdict, or why there is none. */
async function review(
  c: JudgeContext,
  sha: string,
  against: string,
  more: { extra: string; sized: RoleModel | undefined },
): Promise<Verdict | { outcome: Outcome }> {
  const r = await c.agent(
    "reviewer",
    await c.brief(
      "reviewer",
      more.sized ? "safety" : "whole",
      `\nCommit to review: ${sha}${more.extra}`,
      against,
    ),
    more.sized,
  );
  const stop = c.agentStop(r);
  if (stop) return { outcome: stop };
  const verdict = parseVerdict(r.text, sha);
  if (!verdict)
    return { outcome: held("review-unusable", "no readable verdict") };
  const blocking = verdict.findings.filter((f) => f.severity === "blocking");
  emitSafely(c.deps.emit, {
    type: "verdict",
    cardId: c.input.cardId,
    approved: verdict.approved,
    blocking: blocking.length,
    ...(verdict.findings.length > 0 ? { findings: verdict.findings } : {}),
  });
  return verdict;
}

const notesOf = (findings: Finding[]): string[] =>
  findings.filter((f) => f.severity !== "blocking").map(describeFinding);

/**
 * Judges a built card: pictures of its screens, then a fresh reviewer, and a fix round
 * after each refusal, twice at most. A picture that shows no working screen refuses the
 * commit before any reviewer reads it.
 */
export function createJudge(c: JudgeContext): {
  judge(): Promise<Judged>;
  /** The card's gate, which a diff too big for the fast lane changes. */
  gate(): Gate;
} {
  const { deps, input, cwd, base, notes } = c;
  let gate = input.gate;

  const keepNotes = (found: string[]): void => {
    const kept = notes.filter((n) => n.startsWith(LEFT_FAST_LANE));
    notes.splice(0, notes.length, ...kept, ...found);
  };

  const judge = async (): Promise<Judged> => {
    const against = await diffBase(deps.git, cwd, base);
    const size = await diffSize(deps.git, cwd, against, input.cardPath);
    const fastGate = fastLaneGate({ fast: input.fast, gate }, size);
    gate = fastGate.gate;
    if (fastGate.note && !notes.includes(fastGate.note))
      notes.push(fastGate.note);
    const sized = sizedReviewer(size);
    const earlier: string[] = [];

    /** A refused commit gets a fix round, or ends the card when it had its last one. */
    const refused = async (
      findings: string,
      why: string,
    ): Promise<Outcome | undefined> => {
      if (earlier.length >= REVIEW_FIXES)
        return held("review-blocked", findings);
      const o = await c.fixRound("review", `${why}${notUndone(earlier)}`);
      earlier.push(findings);
      return o;
    };

    for (;;) {
      const sha = await c.head();
      const changed = await unnamedFiles(deps.git, input, cwd, against);
      const seen = await lookAt(deps, input, {
        cwd,
        sha,
        against,
        toMatch: (await c.help.read()).look,
        agent: c.agent,
      });
      if (seen.broken.length > 0) {
        const findings = seen.broken.join("\n");
        const o = await refused(findings, brokenFix(sha, findings));
        if (o) return { outcome: o };
        continue;
      }
      const v = await review(c, sha, against, {
        extra: `${unnamedBrief(changed)}${earlierFindings(earlier)}${seen.brief}`,
        sized,
      });
      if ("outcome" in v) return v;
      c.noticed.review(v, v.approved || earlier.length >= REVIEW_FIXES);
      if ((await c.head()) !== sha)
        return {
          outcome: held(
            "head-moved-during-review",
            `verdict is for ${sha}, branch moved`,
          ),
        };
      keepNotes(notesOf(v.findings));
      if (v.approved) return { sha };
      const findings = v.findings
        .filter((f) => f.severity === "blocking")
        .map(describeFinding)
        .join("\n");
      const o = await refused(
        findings,
        `the reviewer blocked commit ${sha}. Fix these findings, and only these:\n${findings}`,
      );
      if (o) return { outcome: o };
    }
  };

  return { judge, gate: () => gate };
}
