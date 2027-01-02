import { describe, expect, it } from "vitest";
import { found, lessonProblems, readLessons } from "./templates/skills/plan/lessons.mjs";

const line = (o: object) => JSON.stringify({ t: "2026-12-31T10:00:00Z", cardId: "T-1", ...o });
const LESSON = "- load fonts from the app itself · happened: the installed app blocks them, T-0005, 2026-12-31 · files: `src/screens/**`, `src/fonts.ts`";

describe("what went wrong in the runs", () => {
  const back = { type: "verdict", findings: [{ severity: "blocking", text: "no PDF comes" }, { severity: "note", text: "a name" }] };

  it("is what held or sent back a card, each once, and not what only waited for it", () => {
    const log = [
      line(back),
      line(back),
      line({ type: "check-finished", ok: false, failed: ["tests"] }),
      line({ type: "held", reason: "parent-held", detail: "waits" }),
      line({ type: "held", reason: "builder-question", detail: "which one?" }),
      line({ type: "last-look", cardId: undefined, role: "tester", findings: [{ severity: "broken", what: "the total" }] }),
      "half a li",
    ].join("\n");
    expect((found(log) as { card: string; what: string }[]).map((w) => `${w.card} ${w.what}`)).toEqual([
      "T-1 the reviewer sent it back: no PDF comes",
      "T-1 checks failed: tests",
      "T-1 stopped (builder-question): which one?",
      "whole run the tester found: the total",
    ]);
  });

  it("starts after the time the file was last settled", () => {
    const md = `# Lessons\n\nRuns read up to: 2026-12-31T11:00:00Z\n${LESSON}\n`;
    const { readTo, lessons } = readLessons(md) as { readTo: string; lessons: { files: string[] }[] };
    expect(lessons[0]?.files).toEqual(["src/screens/**", "src/fonts.ts"]);
    expect(found(`${line(back)}\n${line({ ...back, t: "2026-12-31T12:00:00Z" })}`, readTo)).toHaveLength(1);
  });
});

describe("the lessons file", () => {
  it("is refused when it is long, when a lesson has no proof, and when its files are gone", () => {
    expect(lessonProblems(`# Lessons\n${LESSON}\n`, ["src/fonts.ts"])).toEqual([]);
    expect(lessonProblems(LESSON, ["src/other.ts"]).join()).toContain("its files are gone");
    expect(lessonProblems("- be careful", []).join()).toContain("not a lesson");
    expect(lessonProblems(`${LESSON}\n`.repeat(201), ["src/fonts.ts"])[0]).toContain("201 lines");
  });
});
