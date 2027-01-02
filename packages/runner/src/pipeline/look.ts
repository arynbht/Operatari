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
const COMPARER = `You compare pictures of an app with the drawing its owner approved. Open only the pictures you are given, with Read. Don't read code, the card or any other file: say what you see, not why it is so.`;

/** The agent that only says whether the screens work at all, for a card with no drawing. */
const CHECKER = `You check pictures of an app's screens. Open only the pictures you are given, with Read. Don't read code, the card or any other file: say what you see, not why it is so.`;

const BROKEN = `- BROKEN | <picture's file name> | <what it shows, with the error's own words>
BROKEN is a picture that shows no working screen: an error page, a crash or a stack trace, a page that could not be reached, an empty white page, or one that only loads. A message the app itself shows in its own design (a form that refuses an entry, an empty list, a page that says you are offline) is a working screen.`;

export const brokenBrief = (dir: string): string =>
  `Pictures of the screens as built: the image files in ${dir} (Glob them)

Open each one. Does it show a working screen of the app? Answer with one line per picture that does not, and nothing else:
${BROKEN}
When every picture shows a working screen, answer: none
`;

/** What the builder is told when its pictures show no working screen. */
export const brokenFix = (sha: string, lines: string): string =>
  `pictures of commit ${sha} show screens that don't work:\n${lines}\nOpen each picture, find out why, and fix it. When the same screen is just as broken without this card's change, change nothing and stop with a STOPPED: line that says so and names the picture.`;

export const lookBrief = (drawings: string[], dir: string): string =>
  `The approved drawing: ${drawings.join(", ")}
Pictures of the screens as built: the image files in ${dir} (Glob them)

Compare each built screen the drawing shows with its drawn one. Of several sizes of one screen take only the one nearest the drawing's. Look at each state of it on its own (its file name may say which): one that matches doesn't make up for another, least of all for the screen as it first opens. Leave out what the drawing doesn't show, such as an open sheet.
The owner will open the built screen and expect what they picked. Judge only what they would see, part by part: is each main part of the drawn screen there, as big, and in the same place? What is in the first view that the drawing leaves out? What comes first and biggest in each? Is anything cut off, overlapping or pointing at the wrong thing?
Other data, another day, other names and another number of items are no difference. Neither is a small shift in size or spacing, or one small extra control.

Answer with one line per difference and nothing else, the big ones first:
- BIG | <picture's file name> | <what the drawing shows and what the screen shows, in one sentence>
- small | <picture's file name> | <the same>
${BROKEN}
BIG is a difference that would make the owner say "that isn't what I picked": a main part missing or clearly smaller, the screen arranged another way, or things in the first view the drawing keeps out. With no difference at all, answer: none
`;

const isBroken = (line: string): boolean => line.startsWith("- BROKEN");

/** The differences an answer lists; undefined when it isn't in the form asked for. Pure. */
export function readDifferences(text: string): string[] | undefined {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^- (?:BROKEN|BIG|small) \|/.test(l));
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

/** Files that draw a screen, in any framework. */
const SCREEN =
  /\.(?:[jt]sx|css|scss|sass|less|html?|vue|svelte|astro|erb|haml|slim|blade\.php|twig|cshtml|razor|jinja2?|heex|dart|swift|xaml|fxml)$/i;

/** Whether the card's commits change a screen. */
async function drawsScreens(
  deps: PipelineDeps,
  cwd: string,
  against: string,
): Promise<boolean> {
  const d = await deps.git.run(
    ["diff", "--name-only", `${against}...HEAD`],
    cwd,
  );
  return d.stdout.split(/\r?\n/).some((p) => SCREEN.test(p.trim()));
}

/** What the pictures gave: text for the reviewer, and the ones that show no working screen. */
export interface Seen {
  brief: string;
  broken: string[];
}

const NOTHING: Seen = { brief: "", broken: [] };

const notTaken = (why: string): string =>
  `\n\nTaking pictures of the screens failed on this commit (${why}). Find out whether the app still starts: when this card broke that, it is blocking.`;

/**
 * For a card that changes a screen or has a look to match: takes pictures of the commit
 * under review and has an agent that sees nothing else look at them. A picture that shows
 * no working screen refuses the commit, whatever a reviewer would say: reviewers passed
 * error pages. With a drawing it is compared too, and there the reviewer decides, since the
 * comparison alone also objects to what DESIGN.md allows. Nothing when the repo takes no
 * pictures.
 */
export async function lookAt(
  deps: PipelineDeps,
  input: CardRunInput,
  at: {
    cwd: string;
    sha: string;
    against: string;
    /** The card names a look its screens have to match. */
    toMatch: boolean;
    agent: RunAgent;
  },
): Promise<Seen> {
  const { cwd, sha, agent, toMatch } = at;
  if (!input.config.commands?.screenshots?.[0]) return NOTHING;
  if (!toMatch && !(await drawsScreens(deps, cwd, at.against))) return NOTHING;
  const dir = `${shotsDir(input.repoPath, input.cardId)}/review-${sha.slice(0, 12)}`;
  const taken = await savePictures(deps, input, cwd, dir, sha);
  if (taken === "off") return NOTHING;
  if (taken !== "saved") return { brief: notTaken(taken.failed), broken: [] };
  const drawings = toMatch ? await drawingsOf(deps, cwd) : [];
  const compared = drawings.length > 0;
  const r = await agent(
    "reviewer",
    compared ? lookBrief(drawings, dir) : brokenBrief(dir),
    undefined,
    { roleText: compared ? COMPARER : CHECKER, cwd: dir },
  );
  const found = r.kind === "ok" ? readDifferences(r.text) : undefined;
  const broken = found?.filter(isBroken) ?? [];
  const differences = found?.filter((l) => !isBroken(l));
  emitSafely(deps.emit, {
    type: "note",
    cardId: input.cardId,
    detail: lookNote(r, { broken, differences, compared }),
  });
  const brief = toMatch
    ? picturesBrief(dir, compared ? differences : undefined)
    : "";
  return { brief, broken };
}

function lookNote(
  r: AgentResult,
  seen: {
    broken: string[];
    differences: string[] | undefined;
    compared: boolean;
  },
): string {
  const { broken, differences, compared } = seen;
  if (!differences)
    return `the pictures could not be ${compared ? "compared with the drawing" : "checked"} (${r.error ?? "no readable answer"}); the reviewer does it alone`;
  if (broken.length > 0)
    return `${broken.length} picture(s) show no working screen, so the commit is refused`;
  if (!compared) return "every picture shows a working screen";
  const big = differences.filter((l) => l.startsWith("- BIG")).length;
  return `pictures compared with the drawing: ${big} big and ${differences.length - big} small differences for the reviewer to settle`;
}
