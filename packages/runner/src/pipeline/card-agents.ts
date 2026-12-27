import { DEFAULT_ROLE_MODELS, invokeAgent } from "./agent.js";
import { stoppedLine } from "./diff-hold.js";
import { emitSafely } from "./emit.js";
import { withFloor } from "./floor.js";
import { held } from "./hold-class.js";
import type { cardHelp } from "./skills.js";
import type {
  AgentResult,
  CardRunInput,
  Outcome,
  PipelineDeps,
  Role,
  RoleModel,
} from "./types.js";

const DEFAULT_TURNS = { builder: 60, reviewer: 30 };
const MINUTE = 60_000;
/** How long one agent may take, unless rachetari.json `agentMinutes` says otherwise. */
export const AGENT_MINUTES = 30;

/** An agent with a role of its own: its text, and the folder it starts in. */
export interface AgentOver {
  roleText: string;
  cwd: string;
}

/** The outcome a finished agent leaves its card with, or undefined when the card goes on. */
function outcomeOfAgent(
  input: CardRunInput,
  r: AgentResult,
  spentUsd: number,
): Outcome | undefined {
  const asked = r.role === "builder" ? stoppedLine(r.text) : undefined;
  if (r.kind === "ok" && asked)
    return held(
      "builder-question",
      `${asked} (the question is under "Questions for me" in ${input.cardPath} on card/${input.cardId})`,
    );
  const cap = input.config.budget?.cardUsd;
  const capped = r.kind === "error" && cap !== undefined && spentUsd >= cap;
  if (capped || (r.kind === "ok" && cap !== undefined && spentUsd > cap))
    return held(
      "over-budget",
      `the agents cost $${spentUsd.toFixed(2)}, over budget.cardUsd $${cap.toFixed(2)} (${capped ? `the ${r.role} was stopped before it finished; its uncommitted work is in the card's worktree` : `the work is on card/${input.cardId}`})`,
    );
  if (r.kind === "ok") return undefined;
  const detail = `${r.role}: ${r.error ?? r.kind}`;
  if (r.kind === "usage-limit")
    return { kind: "stopped", reason: "usage-limit", detail };
  if (r.kind === "timeout")
    return { kind: "stopped", reason: "timeout", detail };
  return held("builder-failed", detail);
}

/** Starts the card's agents, one at a time, and keeps what each came to. */
export function createCardAgents(
  deps: PipelineDeps,
  input: CardRunInput,
  at: {
    readRole: (role: Role) => Promise<string>;
    cwd: string;
    help: ReturnType<typeof cardHelp>;
  },
) {
  const { readRole, cwd, help } = at;
  const agents: AgentResult[] = [];
  const cap = input.config.budget?.cardUsd;
  const spentUsd = () =>
    (input.spentUsd ?? 0) + agents.reduce((sum, a) => sum + a.costUsd, 0);
  const agent = async (
    role: Role,
    brief: string,
    sized?: RoleModel,
    over?: AgentOver,
  ): Promise<AgentResult> => {
    const roleModel =
      input.config.models?.roles?.[role] ?? sized ?? DEFAULT_ROLE_MODELS[role];
    const { skills } = await help.read();
    emitSafely(deps.emit, {
      type: "agent-started",
      cardId: input.cardId,
      role,
      ...(skills.length > 0 && !over ? help.record() : {}),
    });
    const r = await invokeAgent({
      role,
      cwd: over?.cwd ?? cwd,
      roleText: over?.roleText ?? withFloor(role, await readRole(role)),
      brief,
      roleModel,
      maxTurns: (input.maxTurns ?? DEFAULT_TURNS)[role],
      // At least a cent: `claude` refuses a cap of 0.
      maxBudgetUsd:
        cap === undefined ? undefined : Math.max(0.01, cap - spentUsd()),
      timeoutMs:
        input.agentTimeoutMs ??
        (input.config.agentMinutes ?? AGENT_MINUTES) * MINUTE,
      env: deps.env,
      envPass: input.config.agentEnv?.pass,
      ...(input.config.agentPermissions
        ? { permissions: input.config.agentPermissions }
        : {}),
      commands: input.config.commands,
      now: deps.now,
      proc: deps.proc,
    });
    agents.push(r);
    emitSafely(deps.emit, {
      type: "agent-finished",
      cardId: input.cardId,
      role,
      kind: r.kind,
      costUsd: r.costUsd,
      tokens: r.tokens,
      turns: r.turns,
      durationMs: r.durationMs,
    });
    return r;
  };
  const agentStop = (r: AgentResult): Outcome | undefined =>
    outcomeOfAgent(input, r, spentUsd());
  return { agents, agent, agentStop };
}
