import { undecidedBugs } from "@arynbht/rachetari-runner";

const SHOWN_BUGS = 20;

/** What agents noticed and the owner has not decided on, the newest last. */
export function bugLines(list: string | undefined): string {
  const bugs = undecidedBugs(list);
  if (bugs.length === 0) return "";
  const older = bugs.length - SHOWN_BUGS;
  return `${[
    `noticed and left alone, for you to decide (${bugs.length}). Write fix, keep or drop after each in .rachetari/bugs.md, then run /card bugs:`,
    ...(older > 0 ? [`  (${older} earlier ones are in the file)`] : []),
    ...bugs.slice(-SHOWN_BUGS).map((b) => `  ${b}`),
  ].join("\n")}\n`;
}
