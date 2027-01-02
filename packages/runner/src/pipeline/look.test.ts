import { describe, expect, it } from "vitest";

import { fakeProc, fakePipelineDeps, fakeGit } from "./fakes.js";
import { lookAt, readDifferences } from "./look.js";
import type { AgentResult, CardRunInput, RunEvent } from "./types.js";

// The reviewer gets pictures of the commit, and what someone who saw only them found.

const DIR = "/r/app/.operatari/shots/T-1/review-abc123";
const BIG =
  "- BIG | today.png | the drawing shows two legs, the screen one body";

const ERROR_PAGE =
  '- BROKEN | home.png | "500 Internal Server Error" on a white page';

const answer = (
  text: string,
  over: Partial<AgentResult> = {},
): AgentResult => ({
  role: "reviewer",
  kind: "ok",
  text,
  costUsd: 0.08,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
  turns: 1,
  durationMs: 1,
  ...over,
});

async function look(o: {
  design?: string;
  there?: string[];
  said?: AgentResult;
  shots?: string[];
  code?: number;
  changed?: string;
  toMatch?: boolean;
}) {
  const events: RunEvent[] = [];
  const asked: Array<{ brief: string; roleText: string; cwd: string }> = [];
  const p = fakeProc(() => ({ code: o.code ?? 0 }));
  const deps = fakePipelineDeps(
    fakeGit([[(a) => a[0] === "diff", { stdout: o.changed ?? "" }]]).git,
    p.proc,
  );
  deps.emit = (e) => void events.push(e);
  deps.fs = {
    readText: (path) =>
      path === "/wt/DESIGN.md" && o.design !== undefined
        ? Promise.resolve(o.design)
        : Promise.reject(new Error("missing")),
    writeText: () => Promise.resolve(),
    exists: (path) => Promise.resolve((o.there ?? []).includes(path)),
  };
  const input = {
    repoPath: "/r/app",
    cardId: "T-1",
    config: { riskPaths: {}, commands: { screenshots: o.shots ?? ["shots"] } },
  } as unknown as CardRunInput;
  const seen = await lookAt(deps, input, {
    cwd: "/wt",
    sha: "abc123",
    against: "develop",
    toMatch: o.toMatch ?? true,
    agent: (_role, text, _sized, over) => {
      asked.push({ brief: text, ...over });
      return Promise.resolve(o.said ?? answer(BIG));
    },
  });
  return { ...seen, asked, events, ran: p.specs };
}

const drawn = {
  design: "The drawing is `design/look.html` and `design/look.png`.",
  there: ["/wt/design/look.png"],
};

describe("pictures for the review", () => {
  it("compares them with the drawing by an agent that is not shown the card", async () => {
    const r = await look(drawn);
    expect(r.ran[0]?.env?.OPERATARI_SHOTS_DIR).toBe(DIR);
    expect(r.asked).toHaveLength(1);
    expect(r.asked[0]?.cwd).toBe(DIR);
    expect(r.asked[0]?.brief).toContain("/wt/design/look.png");
    expect(r.asked[0]?.brief).not.toContain("T-1.md");
  });

  it("gives the reviewer each difference to settle, whatever the builder wrote", async () => {
    const { brief } = await look(drawn);
    expect(brief).toContain(DIR);
    expect(brief).toContain(BIG);
    expect(brief).toContain("The builder's reason for it does not count");
  });

  it("has the screens checked, and the comparison left to the reviewer, when no drawing is a picture", async () => {
    for (const o of [
      { design: "Look: design/look.html" },
      { ...drawn, there: [] },
      {},
    ]) {
      const r = await look(o);
      expect(r.asked[0]?.brief).not.toContain("approved drawing");
      expect(r.asked[0]?.brief).toContain("- BROKEN |");
      expect(r.brief).toContain(DIR);
    }
  });

  it("never opens a picture outside the repo", async () => {
    const design = "`../secret.png` and `/etc/x.png`";
    const r = await look({
      design,
      there: ["/wt/../secret.png", "/wt//etc/x.png"],
    });
    expect(r.asked[0]?.brief).not.toMatch(/secret|etc/);
  });

  it("says so and goes on when the comparison fails", async () => {
    const r = await look({
      ...drawn,
      said: answer("", { kind: "timeout", error: "too slow" }),
    });
    expect(r.brief).toContain(DIR);
    expect(r.brief).not.toContain("BIG |");
    expect(JSON.stringify(r.events)).toContain("could not be compared");
  });

  it("adds nothing when the repo takes no pictures, and says so when taking them failed", async () => {
    expect((await look({ ...drawn, shots: [] })).brief).toBe("");
    const failed = await look({ ...drawn, code: 1 });
    expect(failed.asked).toEqual([]);
    expect(failed.brief).toContain("Find out whether the app still starts");
  });

  it("refuses a commit whose picture shows an error page, whatever else matches", async () => {
    const r = await look({
      ...drawn,
      said: answer(`${ERROR_PAGE}\n${BIG}`),
    });
    expect(r.broken).toEqual([ERROR_PAGE]);
    expect(r.brief).toContain(BIG);
    expect(r.brief).not.toContain("BROKEN");
  });

  it("looks at the screens of a card with no look to match, when it changes one", async () => {
    const plain = { toMatch: false, said: answer(ERROR_PAGE) };
    for (const file of ["src/App.tsx", "app/views/home.erb", "a/b.css"])
      expect((await look({ ...plain, changed: file })).broken, file).toEqual([
        ERROR_PAGE,
      ]);
    const r = await look({ ...plain, changed: "src/api.ts\nsrc/db.sql" });
    expect(r.ran).toEqual([]);
    expect(r.asked).toEqual([]);
    const fine = await look({
      ...plain,
      changed: "a.vue",
      said: answer("none"),
    });
    expect(fine).toMatchObject({ broken: [], brief: "" });
  });
});

describe("readDifferences", () => {
  it("tells no difference from an answer it can't read", () => {
    expect(readDifferences(`Here:\n${BIG}\n- small | a.png | b`)).toHaveLength(
      2,
    );
    expect(readDifferences("none")).toEqual([]);
    expect(readDifferences("They look the same to me.")).toBeUndefined();
  });
});
