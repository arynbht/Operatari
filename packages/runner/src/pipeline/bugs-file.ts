import { join } from "node:path";

export const bugsPath = (repoPath: string): string =>
  join(repoPath, ".operatari", "bugs.md");

/** One line however it was written, and never longer than anyone would read. */
export const oneLine = (text: string): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 700 ? `${line.slice(0, 699)}…` : line;
};

/** Everything on the list, decided or not: only what was noticed, the newest last. */
export const listedBugs = (text: string | undefined): string[] =>
  [...(text ?? "").matchAll(/^- \[[^\]\n]*\] ([^\r\n]+)/gm)].map(
    (m) => m[1] ?? "",
  );

/** What is on the list for one card: from the cards it builds on, or naming it. */
export const notesFor = (
  text: string | undefined,
  { cardId, dependsOn = [] }: { cardId: string; dependsOn?: string[] },
): string[] =>
  [...(text ?? "").matchAll(/^- \[([^\],\n]*)[^\]\n]*\] ([^\r\n]+)/gm)]
    .filter(
      ([, from = "", note = ""]) =>
        dependsOn.includes(from) ||
        (from !== cardId && note.split(/[^\w-]+/).includes(cardId)),
    )
    .map((m) => m[2] ?? "");

/** The things on the list that have no decision yet, as they are written there. */
export const undecidedBugs = (text: string | undefined): string[] =>
  [
    ...(text ?? "").matchAll(
      /^- (\[[^\]\n]*\] [^\n]*?)\r?\n[ \t]+Decision:[ \t]*\r?$/gm,
    ),
  ].map((m) => m[1] ?? "");
