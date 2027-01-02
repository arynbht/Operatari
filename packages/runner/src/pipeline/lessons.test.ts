import { describe, expect, it } from "vitest";

import { lessonsBrief } from "./lessons.js";

const LESSON = (what: string, files: string) =>
  `- ${what} · happened: T-0005, 2026-12-31 · files: ${files}`;

const brief = (md: string | undefined, scope: string[]) =>
  lessonsBrief(
    {
      readText: (p) =>
        md === undefined || p !== "/w/LESSONS.md"
          ? Promise.reject(new Error("no file"))
          : Promise.resolve(md),
    },
    "/w",
    scope,
  );

describe("the lessons a card's agents get", () => {
  const md = [
    "# Lessons",
    LESSON("load fonts from the app itself", "`src/screens/**`"),
    LESSON("keep + and # in a skill's name", "`src/domain/questions.ts`"),
    "- not a lesson at all",
  ].join("\n");

  it("are the ones about its own files", async () => {
    const given = await brief(md, ["src/screens/resume.tsx"]);
    expect(given).toContain("load fonts from the app itself");
    expect(given).not.toContain("keep + and #");
  });

  it("count a folder in scope, either way round", async () => {
    expect(await brief(md, ["src/domain/"])).toContain("keep + and #");
    expect(await brief(md, ["src/screens/jobs/"])).toContain("load fonts");
    expect(await brief(md, ["src/domain/facts.ts"])).toBe("");
  });

  it("are nothing without the file", async () => {
    expect(await brief(undefined, ["src/screens/a.tsx"])).toBe("");
  });
});
