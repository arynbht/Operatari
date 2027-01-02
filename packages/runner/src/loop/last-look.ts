import picomatch from "picomatch";

import { invokeAgent } from "../pipeline/agent.js";
import { AGENT_MINUTES } from "../pipeline/card-agents.js";
import { extractJson } from "../pipeline/review.js";
import type { LookFinding, LookRole, RoleModel } from "../pipeline/types.js";
import { type Opened, mergedPlace } from "./merged-place.js";
import type { RunContext } from "./run-context.js";
import type { CardState, StopReason } from "./types.js";

/** Its worktree's name beside the cards', and its processes' in the machine's care. */
const PLACE = "last-look";
const MINUTE = 60_000;
const TURNS = 80;
const MOST_FINDINGS = 12;

const MODELS: Record<LookRole, RoleModel> = {
  tester: { model: "sonnet", effort: "high" },
  attacker: { model: "opus", effort: "high" },
};

/** What a break-in would be after: the attacker looks only when one of these changed. */
const WORTH_ATTACKING = ["auth", "money", "personalData"] as const;

/**
 * A card whose work is in the place: merged, or waiting as a pull request. One of the fast
 * lane is left out: a small change has to stay fast.
 */
interface Made {
  cs: CardState;
  /** Its own changes, for `git diff`. */
  range: string;
  branch?: string;
}

const madeBy = (cards: readonly CardState[], base: string): Made[] =>
  cards.flatMap((cs): Made[] => {
    const o = cs.card.fast ? undefined : cs.outcome;
    if (o?.kind === "merged") return [{ cs, range: `${o.sha}~1..${o.sha}` }];
    if (o?.kind !== "pr-opened") return [];
    const branch = `card/${cs.card.cardId}`;
    return [{ cs, range: `${base}...${branch}`, branch }];
  });

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The findings in an answer; undefined when it isn't in the form asked for. Pure. */
export function readFindings(
  answer: string,
): { tried: string[]; findings: LookFinding[] } | undefined {
  const json = extractJson(answer) as Record<string, unknown> | undefined;
  if (!Array.isArray(json?.findings) || !Array.isArray(json.tried))
    return undefined;
  const findings = (json.findings as Record<string, unknown>[])
    .filter((f) => text(f?.what) !== "")
    .slice(0, MOST_FINDINGS)
    .map((f): LookFinding => {
      const how = text(f.how);
      // A fault nobody can see again is an opinion.
      const broken = f.severity === "broken" && how !== "";
      return { severity: broken ? "broken" : "note", what: text(f.what), how };
    });
  return { tried: json.tried.map(text).filter(Boolean), findings };
}

function briefOf(at: string, base: string, made: Made[], risky: string[]) {
  const cards = made.map(
    ({ cs, range, branch }) =>
      `- ${cs.card.cardId}: ${cs.card.cardPath}, its changes: git diff ${range}${branch ? " (waits for the owner as a pull request)" : ""}`,
  );
  return `Folder: ${at}
It holds ${base} with everything this run made, put together, and is thrown away afterwards.
What the run made:
${cards.join("\n")}
${risky.length > 0 ? `\nSign-in, money or personal data is in these changed files:\n${risky.map((f) => `- ${f}`).join("\n")}\n` : ""}`;
}

/** The changed files of these cards that sign-in, money or personal data is in. */
async function riskyFiles(
  { deps, input }: RunContext,
  made: Made[],
): Promise<string[]> {
  const { config, repoPath } = input;
  const globs = WORTH_ATTACKING.flatMap((g) => config.riskPaths[g] ?? []);
  if (globs.length === 0) return [];
  const risky = picomatch(globs, { dot: true });
  const found = new Set<string>();
  for (const { range } of made) {
    const d = await deps.pipeline.git.run(
      ["diff", "--name-only", range],
      repoPath,
    );
    for (const line of d.stdout.split(/\r?\n/))
      if (risky(line.trim())) found.add(line.trim());
  }
  return [...found];
}

interface Look {
  role: LookRole;
  roleText: string;
  brief: string;
  cwd: string;
  /** Branches that are not in the place. */
  left: string[];
}

/** One role's look: what it found goes in the state, the report and the events. */
async function look(ctx: RunContext, l: Look): Promise<void> {
  const { deps, input, state, emit } = ctx;
  const { config } = input;
  const { role, left } = l;
  emit({ type: "last-look", role, result: "started" });
  const r = await invokeAgent({
    // It may run what a reviewer may, and edit nothing.
    role: "reviewer",
    cwd: l.cwd,
    roleText: l.roleText,
    brief: l.brief,
    roleModel: config.models?.roles?.[role] ?? MODELS[role],
    maxTurns: TURNS,
    maxBudgetUsd: config.budget?.cardUsd,
    timeoutMs: (config.agentMinutes ?? AGENT_MINUTES) * MINUTE,
    env: deps.pipeline.env,
    envPass: config.agentEnv?.pass,
    ...(config.agentPermissions
      ? { permissions: config.agentPermissions }
      : {}),
    commands: config.commands,
    now: ctx.now,
    proc: ctx.care.procFor(PLACE),
  });
  const seen = r.kind === "ok" ? readFindings(r.text) : undefined;
  const cost = {
    costUsd: r.costUsd,
    minutes: r.durationMs / MINUTE,
    ...(r.model ? { model: r.model } : {}),
  };
  const error = seen ? undefined : (r.error ?? "no readable answer");
  state.lastLook = {
    ...state.lastLook,
    [role]: { ...cost, left, ...(seen ?? { tried: [], findings: [] }), error },
  };
  emit({
    type: "last-look",
    role,
    ...cost,
    ...(seen
      ? { result: "finished", findings: seen.findings }
      : { result: "not-run", detail: error }),
  });
  await ctx.save();
}

/**
 * The last look at a run, on everything it made put together: a tester who uses the app as
 * the owner would, and an attacker when sign-in, money or personal data changed. Each is
 * on while its role file is in the repo. They hold nothing and change nothing: what they
 * find goes in the report and on the bugs list, with what each cost, so a role that finds
 * nothing useful can go (DECISIONS.md D-43). Never throws.
 */
export function createLastLook(ctx: RunContext) {
  const { deps, input, state, base, care, emit } = ctx;
  const { fs } = deps.pipeline;
  const { config, repoPath } = input;
  const place = mergedPlace(ctx, PLACE);

  const roleText = (role: LookRole): Promise<string | undefined> =>
    (config.lastLook ?? ["tester", "attacker"]).includes(role)
      ? fs
          .readText(`${repoPath}/.claude/agents/operatari-${role}.md`)
          .catch(() => undefined)
      : Promise.resolve(undefined);

  const inPlace = async (made: Made[]): Promise<void> => {
    const tester = await roleText("tester");
    const attacker = await roleText("attacker");
    const risky = attacker ? await riskyFiles(ctx, made) : [];
    const roles = [
      ...(tester ? [["tester", tester, []] as const] : []),
      ...(attacker && risky.length > 0
        ? [["attacker", attacker, risky] as const]
        : []),
    ];
    if (roles.length === 0) return;
    const waiting = made.flatMap((m) => m.branch ?? []);
    const opened: Opened = await place.open(waiting);
    if ("error" in opened) throw new Error(opened.error);
    try {
      const here = made.filter((m) => !opened.left.includes(m.branch ?? ""));
      for (const [role, text, files] of roles)
        await look(ctx, {
          role,
          roleText: text,
          brief: briefOf(place.at, base, here, [...files]),
          cwd: place.at,
          left: opened.left,
        });
    } finally {
      await place.remove();
    }
  };

  return {
    /** Once every card has ended. Not when the plan's usage is spent: it would only fail. */
    async finish(stop: StopReason | undefined): Promise<void> {
      const made = madeBy(state.cards, base);
      if (made.length === 0 || stop === "usage-limit") return;
      const asCard: CardState = {
        card: {
          cardId: PLACE,
          cardPath: "",
          cardText: "",
          filesInScope: [],
          gate: "low",
        },
        status: "running",
      };
      await care
        .watch(asCard, () => inPlace(made))
        .catch((e: unknown) =>
          emit({
            type: "last-look",
            role: "tester",
            result: "not-run",
            detail: (e as Error).message,
          }),
        );
    },
  };
}
