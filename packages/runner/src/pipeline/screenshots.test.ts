import { describe, expect, it } from "vitest";

import {
  claudeJson,
  fakeGit,
  fakePipelineDeps,
  fakeProc,
  ok,
} from "./fakes.js";
import { runCard } from "./run-card.js";
import type { CardRunInput, ProcessResult, RunEvent } from "./types.js";

const SHOTS = ["npm", "run", "shots"];

/** One low card, start to end, with `built` as the builder's last words. */
async function runWith(o: {
  screenshots?: string[];
  built?: string;
  shots?: Partial<ProcessResult> | Error;
  /** The card names DESIGN.md, which names a drawing. */
  look?: boolean;
}) {
  const { git } = fakeGit([
    [(a) => a[0] === "diff", ok("M\tsrc/a.ts")],
    [(a) => a.includes("--abbrev-ref"), ok("develop\n")],
    [(a) => a[0] === "rev-parse", ok("sha1\n")],
  ]);
  const { proc, specs } = fakeProc((s) => {
    if (s.bin === "npm") {
      if (o.shots instanceof Error) throw o.shots;
      return o.shots ?? {};
    }
    if (s.bin !== "claude") return {};
    if (s.input?.includes("The approved drawing"))
      return { stdout: claudeJson({ result: "- BIG | a.png | it differs" }) };
    const review = s.input?.includes("Commit to review") === true;
    const approve = JSON.stringify({ approved: true, findings: [] });
    return {
      stdout: claudeJson({ result: review ? approve : (o.built ?? "built") }),
    };
  });
  const written: Array<[string, string]> = [];
  const events: RunEvent[] = [];
  const deps = fakePipelineDeps(git, proc);
  const input: CardRunInput = {
    repoPath: "/r/app",
    cardId: "T-1",
    cardPath: "CARD.md",
    filesInScope: ["src/"],
    gate: "low",
    platform: "linux",
    config: {
      riskPaths: {},
      ...(o.screenshots ? { commands: { screenshots: o.screenshots } } : {}),
    },
  };
  const result = await runCard(
    {
      ...deps,
      fs: {
        ...deps.fs,
        ...(o.look
          ? {
              readText: (path: string) =>
                path.endsWith("/CARD.md")
                  ? Promise.resolve("## Skills\n\n- `DESIGN.md`: the look\n")
                  : path.endsWith("/DESIGN.md")
                    ? Promise.resolve("The drawing: design/look.png")
                    : deps.fs.readText(path),
              exists: () => Promise.resolve(true),
            }
          : {}),
        writeText: async (path, text) => void written.push([path, text]),
      },
      emit: (e) => void events.push(e),
    },
    input,
  );
  const notes = events.flatMap((e) => (e.type === "note" ? [e.detail] : []));
  return {
    result,
    written,
    notes,
    shots: specs.filter((s) => s.bin === "npm"),
    agents: specs.filter((s) => s.bin === "claude"),
  };
}

describe("commands.screenshots", () => {
  it("takes no pictures unless the repo turned them on", async () => {
    for (const screenshots of [undefined, []]) {
      const r = await runWith({ ...(screenshots ? { screenshots } : {}) });
      expect(r.result.outcome.kind).toBe("merged");
      expect(r.shots).toEqual([]);
      expect(r.written).toEqual([]);
    }
  });

  it("runs the command once for a merged card, with the folder to write to", async () => {
    const r = await runWith({ screenshots: SHOTS });
    const dir = "/r/app/.operatari/shots/T-1";
    expect(r.result.outcome.kind).toBe("merged");
    expect(r.shots).toHaveLength(1);
    expect(r.shots[0]?.args).toEqual(["run", "shots"]);
    expect(r.shots[0]?.env).toMatchObject({
      OPERATARI_SHOTS_DIR: dir,
      OPERATARI_CARD_ID: "T-1",
    });
    expect(r.written[0]?.[0]).toBe(`${dir}/taken.json`);
    expect(JSON.parse(r.written[0]?.[1] ?? "")).toMatchObject({ sha: "sha1" });
  });

  it("takes them before the review of a card with a look, for the reviewer to settle", async () => {
    const r = await runWith({ screenshots: SHOTS, look: true });
    const dirs = r.shots.map((s) => s.env?.OPERATARI_SHOTS_DIR);
    const card = "/r/app/.operatari/shots/T-1";
    expect(dirs).toEqual([`${card}/review-sha1`, card]);
    const [, looker, reviewer] = r.agents;
    expect(looker?.cwd).toBe(`${card}/review-sha1`);
    expect(looker?.input).not.toContain("CARD.md");
    expect(reviewer?.input).toContain("- BIG | a.png | it differs");
    expect(r.result.agents).toHaveLength(3);
  });

  it("takes them when a card stops with a question", async () => {
    const r = await runWith({
      screenshots: SHOTS,
      built: "STOPPED: Should the link be kept?",
    });
    expect(r.result.outcome).toMatchObject({ reason: "builder-question" });
    expect(r.shots).toHaveLength(1);
  });

  it("a command that fails, runs out of time or can't start is a note, never a hold", async () => {
    const cases: Array<[Partial<ProcessResult> | Error, RegExp]> = [
      [{ code: 1, stderr: "no browser" }, /failed: no browser/],
      [{ code: 1, timedOut: true }, /after 5 minutes/],
      [new Error("spawn npm ENOENT"), /failed: spawn npm ENOENT/],
    ];
    for (const [shots, note] of cases) {
      const r = await runWith({ screenshots: SHOTS, shots });
      expect(r.result.outcome.kind).toBe("merged");
      expect(r.notes.join("\n")).toMatch(note);
    }
  });
});
