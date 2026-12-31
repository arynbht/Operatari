import { emitSafely } from "./emit.js";
import type { PipelineDeps, Role } from "./types.js";

const MOST = 80;

const short = (s: string): string => {
  const line = s.replace(/\s+/g, " ").trim();
  return line.length > MOST ? `${line.slice(0, MOST - 1)}…` : line;
};

const fileName = (path: unknown): string =>
  typeof path === "string" ? (path.split(/[\\/]/).at(-1) ?? "") : "";

/** What a command is for, by its first words. The command itself is never shown. */
const COMMANDS: Array<[RegExp, string]> = [
  [/\b(vitest|jest|pytest|playwright|cargo test|go test)\b/, "Running tests"],
  [/\b(npm|pnpm|yarn)\b.*\btest/, "Running tests"],
  [/\b(eslint|lint|ruff|biome)\b/, "Running lint"],
  [/\b(tsc|typecheck|mypy)\b/, "Checking types"],
  [/\bbuild\b/, "Building the app"],
  [/\bgit commit\b/, "Committing"],
  [/\bgit (diff|log|show|status)\b/, "Reading the changes"],
];

function doingWith(tool: string, input: Record<string, unknown>) {
  switch (tool) {
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return `Editing ${fileName(input.file_path ?? input.notebook_path)}`;
    case "Write":
      return `Writing ${fileName(input.file_path)}`;
    case "Read":
      return `Reading ${fileName(input.file_path)}`;
    case "Grep":
    case "Glob":
      return "Searching the code";
    case "Bash": {
      const command = String(input.command ?? "");
      const known = COMMANDS.find(([re]) => re.test(command))?.[1];
      const said = input.description;
      return known ?? (typeof said === "string" && said ? said : "At work");
    }
    default:
      return undefined;
  }
}

/** What an agent is doing, in a few words, from one line of its stream. Pure. */
export function doingIn(line: string): string | undefined {
  if (!line.includes('"tool_use"')) return undefined;
  try {
    const m = JSON.parse(line) as {
      type?: string;
      message?: { content?: unknown };
    };
    if (m.type !== "assistant" || !Array.isArray(m.message?.content))
      return undefined;
    const use = (m.message.content as Array<Record<string, unknown>>).findLast(
      (c) => c.type === "tool_use",
    );
    const said =
      use &&
      doingWith(String(use.name), (use.input ?? {}) as Record<string, unknown>);
    return said ? short(said) : undefined;
  } catch {
    return undefined;
  }
}

/** Takes an agent's output as it comes and emits each new thing it does. */
export function tellDoing(
  emit: PipelineDeps["emit"],
  cardId: string,
  role: Role,
): (chunk: string) => void {
  let rest = "";
  let last: string | undefined;
  return (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const text = doingIn(line);
      if (text === undefined || text === last) continue;
      last = text;
      emitSafely(emit, { type: "agent-doing", cardId, role, text });
    }
  };
}
