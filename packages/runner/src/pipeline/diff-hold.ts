import { failureTail } from "./checks.js";
import type { ChecksReport, Outcome } from "./types.js";

/** The builder's "STOPPED: <question>" line, when it stopped to ask. */
export function stoppedLine(text: string): string | undefined {
  return /^\s*STOPPED:\s*(.+)$/m.exec(text)?.[1]?.trim();
}

/** A stop-and-ask diff holds the card at once; one that changes another card's file after its fix round. */
export function diffHold(report: ChecksReport): Outcome | undefined {
  if (report.stopAndAsk.length > 0)
    return {
      kind: "held",
      reason: "stop-and-ask",
      detail: report.stopAndAsk
        .map((f) => `${f.kind}: ${f.path} (${f.detail})`)
        .join("\n"),
    };
  if (report.outOfScope.length > 0)
    return {
      kind: "held",
      reason: "out-of-scope",
      detail: `changes another card: ${report.outOfScope.map((f) => f.path).join(", ")}`,
    };
  return undefined;
}

/**
 * What a builder is told when its diff changes another card's file; undefined when it
 * doesn't, or when the diff needs the owner anyway.
 */
export function strayed(report: ChecksReport): string | undefined {
  if (report.outOfScope.length === 0 || report.stopAndAsk.length > 0)
    return undefined;
  const others = report.runs.some((r) => !r.ok && r.id !== "scope");
  return [
    `these files belong to other cards: ${report.outOfScope.map((f) => f.path).join(", ")}.`,
    "Put each back as it is on the base, and delete the ones you added. What another card asks for is the owner's to change.",
    'Something you noticed for one goes as a line under "Parked" in your own card.',
    ...(others ? [failureTail(report)] : []),
  ].join("\n");
}

/** The hold for a card whose checks fail once the newest base is merged in. */
export const integrationHold = (report: ChecksReport): Outcome => ({
  kind: "held",
  reason:
    report.stopAndAsk.length > 0 ? "stop-and-ask" : "integration-checks-failed",
  detail: [
    ...report.stopAndAsk.map((f) => `${f.kind}: ${f.path}`),
    failureTail(report),
  ]
    .filter(Boolean)
    .join("\n"),
});

export const fixableAfterMerge = (
  o: Outcome,
): o is Extract<Outcome, { kind: "held" }> =>
  o.kind === "held" && o.reason === "integration-checks-failed";
