import { buildAgentEnv } from "../preflight/agent-env.js";
import {
  permissionArgs,
  resolvePermissions,
  type AgentPermissionsConfig,
} from "./permissions.js";
import type {
  AgentKind,
  AgentResult,
  CheckCommands,
  ProcessRunner,
  Role,
  RoleModel,
  TokenUsage,
} from "./types.js";

/** Matches the CLI's usage-limit wording (subscription caps), also rate limits. */
const USAGE_LIMIT =
  /usage limit|limit reached|rate limit|out of (extra )?usage|too many requests|429/i;

export const DEFAULT_ROLE_MODELS: Record<Role, RoleModel> = {
  builder: { model: "sonnet", effort: "medium" },
  reviewer: { model: "opus", effort: "high" },
};

export interface InvokeOptions {
  role: Role;
  cwd: string;
  /** Role file text (instructions), frontmatter allowed. */
  roleText: string;
  /** Ids and paths, never code or diffs; the only file text is the card's skills. */
  brief: string;
  roleModel: RoleModel;
  maxTurns: number;
  /** Dollars this agent may spend; `claude` stops it there. No cap when absent. */
  maxBudgetUsd?: number | undefined;
  timeoutMs: number;
  env: Readonly<Record<string, string | undefined>>;
  /** rachetari.json `agentPermissions`; defaults apply when absent. */
  permissions?: AgentPermissionsConfig;
  commands?: Partial<CheckCommands> | undefined;
  /** rachetari.json `agentEnv.pass`: test-scoped variables the agent gets (agent-env.ts). */
  envPass?: readonly string[] | undefined;
  now(): number;
  proc: ProcessRunner;
  bin?: string;
  /** Told the agent's output as it comes (doing.ts). */
  onStdout?: (chunk: string) => void;
}

export const stripFrontmatter = (t: string) =>
  t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();

/** Argument list for one `claude -p` run. The brief goes on stdin. */
export function buildClaudeArgs(o: {
  roleModel: RoleModel;
  maxTurns: number;
  maxBudgetUsd?: number | undefined;
  roleText: string;
  /** Default `builder`. */
  role?: Role;
  permissions?: AgentPermissionsConfig;
  /** The repo's check commands, which the agent may run. */
  commands?: Partial<CheckCommands> | undefined;
}): string[] {
  return [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--max-turns",
    String(o.maxTurns),
    ...(o.maxBudgetUsd !== undefined
      ? ["--max-budget-usd", o.maxBudgetUsd.toFixed(2)]
      : []),
    "--model",
    o.roleModel.model,
    "--effort",
    o.roleModel.effort,
    "--append-system-prompt",
    stripFrontmatter(o.roleText),
    ...permissionArgs(
      resolvePermissions(o.role ?? "builder", o.permissions, o.commands),
    ),
  ];
}

const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

function tokensOf(usage: unknown): TokenUsage {
  const u = (usage ?? {}) as Record<string, unknown>;
  return {
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    cacheCreation: num(u.cache_creation_input_tokens),
  };
}

const zero: TokenUsage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheCreation: 0,
};

/** The model that cost the most: `claude` uses a small one for chores beside the main one. */
function mainModel(usage: unknown): string | undefined {
  const cost = (u: unknown) =>
    num((u as { costUSD?: unknown } | null)?.costUSD);
  return Object.entries((usage ?? {}) as Record<string, unknown>).sort(
    ([, a], [, b]) => cost(b) - cost(a),
  )[0]?.[0];
}

type Json = Record<string, unknown>;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * The result in what `claude -p` printed: one object, a list of events, or an event per
 * line. Other events can follow it, so it is found by its type.
 */
function resultIn(stdout: string): Json | undefined {
  const whole = parsed(stdout.trim());
  const events = Array.isArray(whole)
    ? (whole as unknown[])
    : whole !== undefined
      ? [whole]
      : stdout
          .split("\n")
          .filter((l) => l.includes('"result"'))
          .map(parsed);
  const objects = events.filter(
    (e): e is Json => typeof e === "object" && e !== null,
  );
  const result = objects.findLast((e) => e.type === "result");
  // Some versions leave the type out.
  return result ?? objects.findLast((e) => e.type === undefined);
}

/** What a run that printed no result said. Its events hold file text, which is no error. */
const unfinished = (stdout: string, stderr: string): string =>
  stderr.trim() ||
  stdout
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("{"))
    .join("\n")
    .trim() ||
  "claude ended without a result";

/** Reads what `claude -p` printed, streamed or whole. Pure. */
export function parseClaudeResult(
  role: Role,
  stdout: string,
  stderr: string,
  code: number,
  durationMs: number,
): AgentResult {
  const base = {
    role,
    costUsd: 0,
    tokens: zero,
    turns: 0,
    durationMs,
    text: "",
  };
  const json = resultIn(stdout);
  if (!json) {
    const said = unfinished(stdout, stderr);
    const kind: AgentKind = USAGE_LIMIT.test(said)
      ? "usage-limit"
      : "unparseable";
    return { ...base, kind, error: said.slice(0, 300) };
  }
  const text = typeof json.result === "string" ? json.result : "";
  const model = mainModel(json.modelUsage);
  const withCost = {
    ...base,
    ...(model ? { model } : {}),
    text,
    costUsd: num(json.total_cost_usd),
    tokens: tokensOf(json.usage),
    turns: num(json.num_turns),
  };
  const subtype = typeof json.subtype === "string" ? json.subtype : "";
  if (json.is_error === true || code !== 0 || subtype.startsWith("error")) {
    const error = text || stderr.trim() || subtype || `exit ${code}`;
    let kind: AgentKind = "error";
    if (USAGE_LIMIT.test(error)) kind = "usage-limit";
    else if (subtype === "error_max_turns") kind = "max-turns";
    return { ...withCost, kind, error: error.slice(0, 300) };
  }
  return { ...withCost, kind: "ok" };
}

/** Runs one fresh agent. Never throws; every failure is a result kind. */
export async function invokeAgent(o: InvokeOptions): Promise<AgentResult> {
  const start = o.now();
  let args: string[];
  try {
    args = buildClaudeArgs(o);
  } catch (e) {
    return {
      role: o.role,
      kind: "error",
      text: "",
      costUsd: 0,
      tokens: zero,
      turns: 0,
      durationMs: 0,
      error: (e as Error).message,
    };
  }
  const r = await o.proc.run({
    bin: o.bin ?? "claude",
    args,
    cwd: o.cwd,
    env: buildAgentEnv(o.env, { pass: o.envPass }),
    input: o.brief,
    timeoutMs: o.timeoutMs,
    ...(o.onStdout ? { onStdout: o.onStdout } : {}),
  });
  const durationMs = o.now() - start;
  const { model } = o.roleModel;
  if (r.timedOut)
    return {
      role: o.role,
      model,
      kind: "timeout",
      text: "",
      costUsd: 0,
      tokens: zero,
      turns: 0,
      durationMs,
      error: `no answer in ${Math.round(o.timeoutMs / 1000)}s (rachetari.json agentMinutes sets the limit)`,
    };
  return {
    model,
    ...parseClaudeResult(o.role, r.stdout, r.stderr, r.code, durationMs),
  };
}
