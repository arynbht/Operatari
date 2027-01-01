import type { RunEvent } from "@arynbht/operatari-runner";

function fullCheckLine(e: Extract<RunEvent, { type: "full-check" }>): string {
  const cards = e.cards.join(", ");
  switch (e.result) {
    case "started":
      return `full check of the merged code started (${cards})`;
    case "passed":
      return `full check of the merged code passed (${cards})`;
    case "failed":
      return `FULL CHECK FAILED on the merged code; merged since ${e.passed ? "it last passed" : "the run began"}: ${cards}. What failed is in .operatari/run-report.md`;
    case "not-run":
      return `full check could not run: ${(e.detail ?? "").split("\n")[0]}`;
  }
}

function lastLookLine(e: Extract<RunEvent, { type: "last-look" }>): string {
  if (e.result === "started") return `${e.role} started on the whole run`;
  if (e.result === "not-run")
    return `${e.role} gave no answer: ${(e.detail ?? "").split("\n")[0]}`;
  const all = e.findings ?? [];
  const broken = all.filter((f) => f.severity === "broken");
  return `${e.role}: ${broken.length} broken, ${all.length - broken.length} notes ($${(e.costUsd ?? 0).toFixed(2)})${broken.map((f) => `\n  BROKEN: ${f.what}`).join("")}`;
}

/** An event of the run itself, not of one card. */
function runLine(e: Exclude<RunEvent, { cardId: string }>): string {
  switch (e.type) {
    case "waiting":
      return `waiting for your answer: ${e.cardIds.join(", ")}. Write it after "Answer:" in .operatari/questions.md; this run picks it up by itself`;
    case "full-check":
      return fullCheckLine(e);
    case "last-look":
      return lastLookLine(e);
    case "stepped-in":
      return `someone stepped in: ${e.how}`;
    case "run-stopped":
      return `run stopped: ${e.reason}${e.detail ? `: ${e.detail}` : ""}`;
  }
}

function startedLine(e: Extract<RunEvent, { type: "agent-started" }>): string {
  const skills = e.skills?.length ? ` (skills: ${e.skills.join(", ")})` : "";
  return `${e.cardId}: ${e.role} started on ${e.model}${skills}`;
}

/** One line for the terminal and `operatari status`. */
export function eventLine(e: RunEvent): string {
  switch (e.type) {
    case "card-started":
      return `${e.cardId}: started`;
    case "agent-started":
      return startedLine(e);
    case "agent-finished":
      return `${e.cardId}: ${e.role} ${e.kind} ($${e.costUsd.toFixed(2)})`;
    case "check-finished":
      return `${e.cardId}: checks ${e.ok ? "pass" : `fail (${e.failed.join(", ")})`}${e.skipped ? ` [skipped: ${e.skipped.join(", ")}]` : ""}`;
    case "agent-doing":
    case "said":
      return `${e.cardId}: ${e.text}`;
    case "noticed":
      return `${e.cardId}: ${e.urgent ? "CRASH OR LOST DATA" : "noticed"} (${e.by}): ${e.text.split("\n")[0]}`;
    case "verdict":
      return `${e.cardId}: review ${e.approved ? "approved" : `blocked (${e.blocking})`}`;
    case "merged":
      return `${e.cardId}: merged ${e.sha}`;
    case "pr-opened":
      return `${e.cardId}: PR ${e.url}`;
    case "held":
      return `${e.cardId}: HELD ${e.reason}: ${e.detail.split("\n")[0]}`;
    case "question":
      return `${e.cardId}: needs you: ${e.detail.split("\n")[0]}`;
    case "cleanup":
      return `${e.cardId}: cleanup ${e.status}`;
    case "note":
      return `${e.cardId}: note: ${e.detail}`;
    case "usage-warning":
      return `${e.cardId}: usage limit: ${e.detail}`;
    default:
      return runLine(e);
  }
}
