import { type RunSummary, undecidedBugs } from "@arynbht/operatari-runner";

export function summaryText(
  summary: RunSummary,
  json: boolean | undefined,
): string {
  const detail = summary.state.stopDetail;
  if (json)
    return `${JSON.stringify({ stopReason: summary.stopReason, stopDetail: detail, costUsd: summary.costUsd, usage: summary.usage, cards: summary.cards }, null, 2)}\n`;
  return `${[
    `run ${summary.stopReason}${detail ? `: ${detail}` : ""}`,
    `cost $${summary.costUsd.toFixed(2)}; ${summary.usage.cards} card(s), ${summary.usage.reviewableLines} line(s)`,
    ...(summary.stopReason === "github-failing"
      ? [
          "nothing more is merged until they pass. When a card here is the repair, run it with --even-if-failing",
        ]
      : []),
    ...summary.cards.map((c) => `  ${c.cardId}: ${c.outcome.kind}`),
    ...(summary.state.fullCheck?.last?.ok === false
      ? ["THE MERGED CODE FAILS ITS FULL CHECK: the report says what failed"]
      : []),
    "report: .operatari/run-report.md",
    "questions: .operatari/questions.md",
  ].join("\n")}\n`;
}

const SHOWN_BUGS = 20;

/** What agents noticed and the owner has not decided on, the newest last. */
export function bugLines(list: string | undefined): string {
  const bugs = undecidedBugs(list);
  if (bugs.length === 0) return "";
  const older = bugs.length - SHOWN_BUGS;
  return `${[
    `noticed and left alone, for you to decide (${bugs.length}). Write fix, keep or drop after each in .operatari/bugs.md, then run /card bugs:`,
    ...(older > 0 ? [`  (${older} earlier ones are in the file)`] : []),
    ...bugs.slice(-SHOWN_BUGS).map((b) => `  ${b}`),
  ].join("\n")}\n`;
}
