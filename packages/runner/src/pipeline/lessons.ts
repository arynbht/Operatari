import picomatch from "picomatch";

import type { PipelineDeps } from "./types.js";

/** More than this is not read, and the newest are the last ones in the file. */
const MOST = 8;
const MOST_CHARS = 500;

/** One bullet of LESSONS.md; `kit/setup/templates/skills/plan/lessons.mjs` has its form. */
const LESSON = /^- .+ · happened: .+ · files: (.+)$/;

/** Whether two globs or paths can name one file: a folder in scope covers what is in it. */
function meets(glob: string, scope: string): boolean {
  const folder = scope.replace(/\/?(?:\*+)?$/, "");
  return (
    picomatch.isMatch(scope, glob, { dot: true }) ||
    (scope !== folder && glob.startsWith(`${folder}/`)) ||
    picomatch.isMatch(`${folder}/x`, glob, { dot: true })
  );
}

/** What went wrong before in the files this card names; nothing when there is none. */
export async function lessonsBrief(
  fs: Pick<PipelineDeps["fs"], "readText">,
  cwd: string,
  filesInScope: readonly string[],
): Promise<string> {
  const text = await fs.readText(`${cwd}/LESSONS.md`).catch(() => "");
  const mine = text.split(/\r?\n/).filter((line) => {
    const files = LESSON.exec(line)?.[1]?.match(/[^`, ]+(?=`)/g) ?? [];
    return files.some((g) => filesInScope.some((f) => meets(g, f)));
  });
  if (mine.length === 0) return "";
  return `\nWhat went wrong here before (LESSONS.md). Don't let it happen again; the card still wins:\n${mine
    .slice(-MOST)
    .map((l) => l.slice(0, MOST_CHARS))
    .join("\n")}`;
}
