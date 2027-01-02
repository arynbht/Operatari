import { createCardAgents } from "./card-agents.js";
import { describeChecks, failureTail } from "./checks.js";
import { CHECKS_FOR, createCardChecks } from "./card-checks.js";
import { opensPr, REPUSH_BRANCH } from "../loop/repush.js";
import { parseVerdict } from "./review.js";
import { emitSafely } from "./emit.js";
import type {
  CardRunInput,
  CardRunResult,
  ChecksReport,
  FixRoundKind,
  Outcome,
  PipelineDeps,
  Role,
  RunEvent,
  Verdict,
} from "./types.js";
import {
  diffSize,
  fastLaneGate,
  LEFT_FAST_LANE,
  sizedReviewer,
} from "./fast-lane.js";
import { excludeLinkedDeps, linkDependencies, linkNote } from "./link-deps.js";
import { cutFrom, diffBase } from "./diff-base.js";
import { held } from "./hold-class.js";
import { conflictMarks, mergeBaseIn } from "./integrate.js";
import { mergeLow } from "./merge-low.js";
import { markCardDone } from "./mark-done.js";
import { describeFinding, prBody } from "./pr-body.js";
import {
  diffHold,
  fixableAfterMerge,
  integrationHold,
  strayed,
} from "./diff-hold.js";
import { lookAt } from "./look.js";
import { createNoticer } from "./noticed.js";
import { takeScreenshots } from "./screenshots.js";
import {
  answersBrief,
  carryOnBrief,
  conflictBrief,
  decisionsBrief,
  openWorktree,
} from "./answered.js";
import { commitLeftovers } from "./leftovers.js";
import { ALONE } from "./turns.js";
import {
  cardHelp,
  skillsBrief,
  skillsForFix,
  type SkillsAs,
} from "./skills.js";
import { attachedWorktree } from "./worktree.js";

function emit(deps: PipelineDeps, event: RunEvent): void {
  emitSafely(deps.emit, event);
}

/** How a card is delivered once reviewed: `low` cards merge, or open a PR. */
export type Delivery = "merge" | "pr";

/**
 * A card built and pre-checked, waiting for its review. Opaque to the loop:
 * it holds the card's worktree, its agents so far and its fix rounds.
 */
export interface CardSession {
  readonly cardId: string;
  /** The judge, then delivery. Never throws for an expected failure. */
  judgeAndDeliver(): Promise<CardRunResult>;
  /** Delivery alone, for a commit a reviewer already approved. */
  deliver(reviewedSha: string): Promise<CardRunResult>;
}

export type BuildResult =
  | { stage: "pre-checked"; session: CardSession }
  | { stage: "done"; result: CardRunResult };

type ReadRole = (role: Role) => Promise<string>;

/**
 * The runner's role file is `.claude/agents/operatari-<role>.md`, so a repo's own
 * `builder.md` (an interactive subagent, say) is never mistaken for it. Repos set up
 * before that name have `rachetari-<role>.md` or only `<role>.md`, which is read instead.
 */
export async function readRoleFile(
  fs: PipelineDeps["fs"],
  repoPath: string,
  role: Role,
): Promise<string> {
  const read = (name: string) =>
    fs.readText(`${repoPath}/.claude/agents/${name}.md`);
  return read(`operatari-${role}`)
    .catch(() => read(`rachetari-${role}`))
    .catch(() => read(role));
}

const defaultReadRole =
  (deps: PipelineDeps, input: CardRunInput): ReadRole =>
  (role) =>
    readRoleFile(deps.fs, input.repoPath, role);

/**
 * One card, start to outcome. Stages:
 * worktree -> fresh builder -> checks -> (one check and one scope fix round, fresh builder) -> fresh
 * reviewer bound to the commit -> (on a block, a review fix round and a fresh reviewer,
 * twice at most) -> merge the base in, and re-check unless nothing changed -> deliver: a
 * needs-you card (or any card with `deliver: "pr"`, or any card on a base that is not the
 * integration branch, or built on an unmerged one) opens a PR, a low card merges --no-ff and pushes. Never throws for
 * an expected failure; the outcome says why.
 */
export async function runCard(
  deps: PipelineDeps,
  input: CardRunInput,
  readRole: ReadRole = defaultReadRole(deps, input),
): Promise<CardRunResult> {
  const built = await buildCard(deps, input, readRole);
  return built.stage === "done"
    ? built.result
    : built.session.judgeAndDeliver();
}

/**
 * The first half: worktree, builder, checks and the check fix round. A card
 * that passes is pre-checked and waits, in its worktree, for `judgeAndDeliver`.
 */
export async function buildCard(
  deps: PipelineDeps,
  input: CardRunInput,
  readRole: ReadRole = defaultReadRole(deps, input),
): Promise<BuildResult> {
  const startedAt = deps.now();
  const early = (outcome: Outcome): BuildResult => ({
    stage: "done",
    result: {
      cardId: input.cardId,
      outcome,
      agents: [],
      fixRounds: 0,
      startedAt,
      endedAt: deps.now(),
    },
  });
  const platform = input.platform ?? process.platform;
  const wt = await (deps.turns ?? ALONE).git(async () => {
    const opened = await openWorktree(deps, input);
    if (opened.ok) await linkIntoWorktree(deps, input, opened.path, platform);
    return opened;
  });
  if (!wt.ok) return early(held("worktree-failed", wt.error));
  return openSession(deps, input, readRole, wt, startedAt).build();
}

/**
 * Picks a pre-checked card up again after a restart: its worktree and branch are still
 * there. Undefined when they are not, and the card has to be built again.
 */
export async function attachCard(
  deps: PipelineDeps,
  input: CardRunInput,
  readRole: ReadRole = defaultReadRole(deps, input),
): Promise<CardSession | undefined> {
  const wt = await attachedWorktree(deps.git, input.repoPath, input.cardId);
  return wt && openSession(deps, input, readRole, wt, deps.now()).session;
}

/** Fix rounds a card's reviews may ask for; the review after the last one decides. */
const REVIEW_FIXES = 2;

/** What earlier reviews blocked on, for the next one, which still reads the whole diff. */
const earlierFindings = (earlier: string[]): string =>
  earlier.length === 0
    ? ""
    : `\nEarlier reviews of this card blocked on the findings below. Check that each is fixed, then review the whole diff as you would any other: a fix can break something else.\n${earlier.join("\n")}`;

function openSession(
  deps: PipelineDeps,
  input: CardRunInput,
  readRole: ReadRole,
  wt: { path: string; branch: string; conflicts?: string[] },
  startedAt: number,
) {
  const fixRoundKinds: FixRoundKind[] = [];
  const notes: string[] = [];
  const target = input.base ?? "develop";
  const base = cutFrom(input);
  const integration = input.config.integration ?? REPUSH_BRANCH;
  const platform = input.platform ?? process.platform;
  const { path: cwd, branch } = wt;
  const turns = deps.turns ?? ALONE;

  const help = cardHelp(deps.fs, cwd, input.cardPath);
  const noticed = createNoticer(deps, input, cwd);

  const allNotes = () => [...olderTests(), ...notes];
  const finish = (outcome: Outcome): CardRunResult => ({
    cardId: input.cardId,
    outcome,
    agents,
    fixRounds: fixRoundKinds.length,
    ...(fixRoundKinds.length > 0 ? { fixRoundKinds } : {}),
    ...(allNotes().length > 0 ? { notes: allNotes() } : {}),
    ...help.record(),
    startedAt,
    endedAt: deps.now(),
  });

  const pictured = (r: CardRunResult) => takeScreenshots(deps, input, cwd, r);

  const { agents, agent, agentStop } = createCardAgents(deps, input, {
    readRole,
    cwd,
    help,
  });
  const { checks, checksOnce, olderTests } = createCardChecks(
    deps,
    input,
    { cwd, base, platform },
    async () => (await help.read()).redesign,
  );
  const leftovers = (msg: string) => commitLeftovers(deps.git, cwd, msg);
  const head = async (): Promise<string> =>
    (await deps.git.run(["rev-parse", "HEAD"], cwd)).stdout.trim();
  const checkLines = describeChecks(platform, input.config.commands, base);
  const brief = async (role: Role, as: SkillsAs, extra = "", against = base) =>
    `Card: ${input.cardPath}\nCard id: ${input.cardId}\nWorktree: ${cwd}\nBranch: ${branch}\nBase: ${against}\n${CHECKS_FOR[role]}\n${checkLines}${decisionsBrief(input.decisions)}${answersBrief(input.answers)}${skillsBrief(role, await help.read(), as)}${await noticed.known()}${extra}`;

  const fixRound = async (
    kind: FixRoundKind,
    why: string,
    as: SkillsAs = "paths",
  ): Promise<Outcome | undefined> => {
    fixRoundKinds.push(kind);
    const fb = await agent(
      "builder",
      await brief("builder", as, `\nFix round (${kind}): ${why}`),
    );
    await noticed.parked();
    const s = agentStop(fb);
    if (s) return s;
    const uncommitted = await leftovers(
      `card ${input.cardId}: ${kind} fix round`,
    );
    if (uncommitted) return uncommitted;
    return settle(await checks(), kind);
  };

  /**
   * What the checks come to: undefined when they pass, else a fix round or a hold. A diff
   * that left the card's files gets one round to take that back, and a build whose checks
   * failed one round to fix them; the other rounds are the last try.
   */
  const settle = async (
    rep: ChecksReport,
    after?: FixRoundKind,
  ): Promise<Outcome | undefined> => {
    const takeBack = strayed(rep);
    if (takeBack && !fixRoundKinds.includes("scope"))
      return fixRound("scope", takeBack);
    const hold = diffHold(rep);
    if (hold) return hold;
    if (rep.ok) return undefined;
    const built = after === undefined || after === "scope";
    if (built && !fixRoundKinds.includes("check"))
      return fixRound(
        "check",
        `the checks failed.\n${failureTail(rep)}`,
        skillsForFix(rep),
      );
    return held(
      "checks-failed-twice",
      `after the ${after ?? "check"} fix round:\n${failureTail(rep)}`,
    );
  };

  const build = async (): Promise<BuildResult> => {
    const done = async (o: Outcome): Promise<BuildResult> => ({
      stage: "done",
      result: await pictured(finish(o)),
    });
    const b = await agent(
      "builder",
      await brief(
        "builder",
        "whole",
        carryOnBrief(input) + conflictBrief(wt.conflicts, base),
      ),
    );
    await noticed.parked();
    const stop = agentStop(b);
    if (stop) return done(stop);
    const uncommitted = await leftovers(
      `card ${input.cardId}: builder changes`,
    );
    if (uncommitted) return done(uncommitted);
    const marks = await conflictMarks(deps.git, cwd, wt.conflicts);
    if (marks) return done(marks);
    const failed = await settle(await checks());
    return failed ? done(failed) : { stage: "pre-checked", session };
  };

  let gate = input.gate;
  const judge = async (): Promise<{ sha: string } | { outcome: Outcome }> => {
    const against = await diffBase(deps.git, cwd, base);
    const size = await diffSize(deps.git, cwd, against, input.cardPath);
    const fastGate = fastLaneGate({ fast: input.fast, gate }, size);
    gate = fastGate.gate;
    if (fastGate.note && !notes.includes(fastGate.note))
      notes.push(fastGate.note);
    const sized = sizedReviewer(size);
    const earlier: string[] = [];
    for (;;) {
      const sha = await head();
      const pictures = (await help.read()).look
        ? await lookAt(deps, input, { cwd, sha, agent })
        : "";
      const r = await agent(
        "reviewer",
        await brief(
          "reviewer",
          sized ? "safety" : "whole",
          `\nCommit to review: ${sha}${earlierFindings(earlier)}${pictures}`,
          against,
        ),
        sized,
      );
      const stop = agentStop(r);
      if (stop) return { outcome: stop };
      const verdict: Verdict | undefined = parseVerdict(r.text, sha);
      if (!verdict)
        return { outcome: held("review-unusable", "no readable verdict") };
      const blocking = verdict.findings.filter(
        (f) => f.severity === "blocking",
      );
      emit(deps, {
        type: "verdict",
        cardId: input.cardId,
        approved: verdict.approved,
        blocking: blocking.length,
        ...(verdict.findings.length > 0 ? { findings: verdict.findings } : {}),
      });
      const lastReview = verdict.approved || earlier.length >= REVIEW_FIXES;
      noticed.review(verdict, lastReview);
      if ((await head()) !== sha)
        return {
          outcome: held(
            "head-moved-during-review",
            `verdict is for ${sha}, branch moved`,
          ),
        };
      const kept = notes.filter((n) => n.startsWith(LEFT_FAST_LANE));
      notes.splice(
        0,
        notes.length,
        ...kept,
        ...verdict.findings
          .filter((f) => f.severity !== "blocking")
          .map(describeFinding),
      );
      if (verdict.approved) return { sha };
      const findings = blocking.map(describeFinding).join("\n");
      if (lastReview) return { outcome: held("review-blocked", findings) };
      const o = await fixRound(
        "review",
        `the reviewer blocked commit ${sha}. Fix these findings, and only these:\n${findings}${
          earlier.length > 0
            ? `\nAn earlier round fixed these, so don't undo it:\n${earlier.join("\n")}`
            : ""
        }`,
      );
      earlier.push(findings);
      if (o) return { outcome: o };
    }
  };

  const deliver = async (reviewedSha: string): Promise<Outcome> => {
    const { deliver: how } = input;
    const byPr =
      input.stackedOn !== undefined ||
      opensPr({ integration, ...(how && { deliver: how }) }, target, gate);
    const conflict = await turns.git(() =>
      mergeBaseIn(deps.git, { cwd, base, ontoLocal: !byPr }),
    );
    if (conflict) return conflict;
    const again = await checksOnce();
    if (!again.ok) return integrationHold(again);
    const toOwner = byPr || again.forOwner.length > 0;
    const { title, parked } = await markCardDone(deps, input, cwd, !toOwner);
    if (toOwner)
      return turns.git(() =>
        openPullRequest(deps, {
          cwd,
          branch,
          base: target,
          title: `card ${input.cardId}${title ? `: ${title}` : ""}`,
          body: prBody(
            {
              cardPath: input.cardPath,
              gate,
              base,
              branch,
              on: input.stackedOn,
            },
            reviewedSha,
            fixRoundKinds,
            allNotes(),
            again.forOwner,
            parked,
          ),
        }),
      );
    return turns.git(() =>
      mergeLow(deps, input.repoPath, branch, base, integration),
    );
  };

  /**
   * Delivers a reviewed commit. When the checks fail with the newest base merged in, a
   * builder fixes that once, outside the turn so other cards can deliver, and a fresh
   * reviewer reads the result before it is tried again.
   */
  const land = async (reviewedSha: string): Promise<CardRunResult> => {
    const o = await turns.deliver(() => deliver(reviewedSha));
    const mayFix = !fixRoundKinds.includes("integration");
    if (!mayFix || !fixableAfterMerge(o))
      return { ...(await pictured(finish(o))), reviewedSha };
    const failed = await fixRound(
      "integration",
      `the checks passed on this card alone and fail now that ${base} is merged in. What ${base} brought is right; change this card's work to fit it.\n${o.detail}`,
    );
    return failed ? pictured(finish(failed)) : judgeAndDeliver();
  };
  const judgeAndDeliver = async (): Promise<CardRunResult> => {
    const j = await judge();
    return "outcome" in j ? pictured(finish(j.outcome)) : land(j.sha);
  };

  const session: CardSession = {
    cardId: input.cardId,
    judgeAndDeliver,
    deliver: land,
  };
  return { build, session };
}

async function linkIntoWorktree(
  deps: PipelineDeps,
  input: CardRunInput,
  cwd: string,
  platform: string,
): Promise<void> {
  const link = await linkDependencies(deps.fs, input.repoPath, cwd, platform);
  if (link.status === "linked")
    await excludeLinkedDeps(deps.fs, deps.git, cwd, !!link.packages);
  const detail = linkNote(link);
  if (detail) emit(deps, { type: "note", cardId: input.cardId, detail });
}

async function openPullRequest(
  deps: PipelineDeps,
  a: { cwd: string; branch: string; base: string; title: string; body: string },
): Promise<Outcome> {
  const push = await deps.git.run(["push", "-u", "origin", a.branch], a.cwd);
  if (push.code !== 0)
    return held("push-failed", push.stderr.trim().slice(0, 300));
  const pr = await deps.prs.open(a);
  return pr.ok
    ? { kind: "pr-opened", url: pr.url }
    : held("pr-failed", pr.error);
}
