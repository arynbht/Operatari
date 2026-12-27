import type { AgentResult, CardRunInput, PipelineDeps, Role } from "./types.js";
import type { AgentOver } from "./card-agents.js";
import { emitSafely } from "./emit.js";
import { savePictures, shotsDir } from "./screenshots.js";

/** Pictures DESIGN.md names, such as `design/look.png`: the drawing, as an image. */
const PICTURE = /[\w./-]+\.(?:png|jpe?g|webp)\b/gi;
const MAX_DRAWINGS = 4;

/**
 * What the agent that compares pictures is told. It never sees the card: in a trial run a
 * reviewer who did saw the same difference and passed it, because the builder's own notes
 * on the card explained it.
 */
const LOOKER = `You compare pictures of an app with the drawing its owner approved. Open only the pictures you are given, with Read. Don't read code, the card or any other file: say what you see, not why it is so.`;

export const lookBrief = (drawings: string[], dir: string): string =>
  `The approved drawing: ${drawings.join(", ")}
Pictures of the screens as built: the image files in ${dir} (Glob them)

Compare each built screen the drawing shows with its drawn one. Of several sizes of one screen take only the one nearest the drawing's. Look at each state of it on its own (its file name may say which): one that matches doesn't make up for another, least of all for the screen as it first opens. Leave out what the drawing doesn't show, such as an open sheet.
The owner will open the built screen and expect what they picked. Judge only what they would see, part by part: is each main part of the drawn screen there, as big, and in the same place? What is in the first view that the drawing leaves out? What comes first and biggest in each? Is anything cut off, overlapping or pointing at the wrong thing?
Other data, another day, other names and another number of items are no difference. Neither is a small shift in size or spacing, or one small extra control.

Answer with one line per difference and nothing else, the big ones first:
- BIG | <picture's file name> | <what the drawing shows and what the screen shows, in one sentence>
- small | <picture's file name> | <the same>
BIG is a difference that would make the owner say "that isn't what I picked": a main part missing or clearly smaller, the screen arranged another way, or things in the first view the drawing keeps out. With no difference at all, answer: none
`;

/** The differences an answer lists; undefined when it isn't in the form asked for. Pure. */
export function readDifferences(text: string): string[] | undefined {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^- (?:BIG|small) \|/.test(l));
  if (lines.length > 0) return lines;
  return /^\W*none\W*$/i.test(text.trim()) ? [] : undefined;
}

const PICTURES = (dir: string): string => `

Pictures of the screens at this commit are in ${dir}. Look at the ones of the screens this card builds, and compare them with the drawing DESIGN.md names.`;

const SETTLE = `
A difference is \`blocking\` when the owner, who picked that drawing, would say "that isn't what I picked": a main part missing or clearly smaller, the screen arranged another way, or things in the first view the drawing keeps out. It is not when:
- it is on a screen, or a part of one, that this card does not build;
- the app is in another state than the drawing (nothing is running, a rest day), and the code draws that part in the drawn state;
- DESIGN.md or the owner's own answer asks for it as built. Quote the line.
The builder's reason for it does not count, wherever it is written (the card's Decisions, a comment, the commit message): the owner has not agreed to it. Neither do passing checks.
For a blocking one, \`where\` is the line that draws that part, and \`evidence\` is the picture's name, what it shows and what the drawing shows. The rest are notes.
`;

const seenBrief = (differences: string[] | undefined): string => {
  if (!differences?.length) return "";
  return `
Someone who saw only the pictures and the drawing, not the card or the code, found these differences. Settle every BIG one: look at the picture yourself, then either block on it or say in a note which exception below holds.
${differences.join("\n")}`;
};

/** The part of the reviewer's brief on the pictures. Pure. */
export const picturesBrief = (
  dir: string,
  differences: string[] | undefined,
): string => `${PICTURES(dir)}${seenBrief(differences)}${SETTLE}`;

type RunAgent = (
  role: Role,
  brief: string,
  sized: undefined,
  over: AgentOver,
) => Promise<AgentResult>;

/** The pictures DESIGN.md names that are there, as absolute paths. */
async function drawingsOf(deps: PipelineDeps, cwd: string): Promise<string[]> {
  const design = await deps.fs.readText(`${cwd}/DESIGN.md`).catch(() => "");
  const named = [...new Set(design.match(PICTURE) ?? [])].filter(
    (p) => !p.startsWith("/") && !p.split("/").includes(".."),
  );
  const there: string[] = [];
  for (const p of named)
    if ((await deps.fs.exists?.(`${cwd}/${p}`)) ?? false)
      there.push(`${cwd}/${p}`);
  return there.slice(0, MAX_DRAWINGS);
}

/**
 * For a card with a look to match: takes pictures of the commit under review, has an agent
 * that sees nothing else compare them with the drawing, and gives the reviewer both. The
 * reviewer decides: the comparison alone also objects to what DESIGN.md allows. Nothing
 * when the repo takes no pictures or they failed.
 */
export async function lookAt(
  deps: PipelineDeps,
  input: CardRunInput,
  at: { cwd: string; sha: string; agent: RunAgent },
): Promise<string> {
  const { cwd, sha, agent } = at;
  const dir = `${shotsDir(input.repoPath, input.cardId)}/review-${sha.slice(0, 12)}`;
  if (!(await savePictures(deps, input, cwd, dir, sha))) return "";
  const drawings = await drawingsOf(deps, cwd);
  if (drawings.length === 0) return picturesBrief(dir, undefined);
  const r = await agent("reviewer", lookBrief(drawings, dir), undefined, {
    roleText: LOOKER,
    cwd: dir,
  });
  const found = r.kind === "ok" ? readDifferences(r.text) : undefined;
  const big = found?.filter((l) => l.startsWith("- BIG")).length ?? 0;
  emitSafely(deps.emit, {
    type: "note",
    cardId: input.cardId,
    detail: found
      ? `pictures compared with the drawing: ${big} big and ${found.length - big} small differences for the reviewer to settle`
      : `the pictures could not be compared with the drawing (${r.error ?? "no readable answer"}); the reviewer does it alone`,
  });
  return picturesBrief(dir, found);
}
