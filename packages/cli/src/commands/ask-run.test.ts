import { describe, expect, it } from "vitest";

import type { LoopCard, RunState } from "@arynbht/operatari-runner";

import { type AskEnv, delayLines, runAdd, runFinish } from "./ask-run.js";
import { card } from "./fixtures.js";

const loopCard = (id: string, over: Partial<LoopCard> = {}): LoopCard => ({
  cardId: id,
  cardPath: `cards/${id}.md`,
  cardText: "",
  filesInScope: [`src/${id}/`],
  gate: "low",
  ...over,
});

const state = (over: Partial<RunState> = {}): RunState => ({
  v: 1,
  runId: "run-1",
  startedAt: 0,
  status: "running",
  lanes: 2,
  usage: { cards: 0, reviewableLines: 0 },
  cards: [
    { card: loopCard("T-0011"), status: "running" },
    { card: loopCard("T-0012"), status: "pending" },
    { card: loopCard("T-0013"), status: "pending" },
    {
      card: loopCard("T-0014"),
      status: "done",
      outcome: { kind: "held", reason: "out-of-scope", detail: "x" },
    },
  ],
  ...over,
});

function world(o: { run?: RunState; alive?: boolean } = {}) {
  const files = new Map([
    ["/r/app/.operatari/run.json", JSON.stringify(o.run ?? state())],
    [
      "/r/app/.operatari/run-procs.json",
      JSON.stringify({ v: 1, runner: { pid: 7, at: 0 }, children: [] }),
    ],
    ["/r/app/operatari.json", JSON.stringify({ riskPaths: {} })],
    ["/r/app/cards/T-0001.md", card("T-0001")],
    ["/r/app/cards/T-0003.md", card("T-0003", "draft")],
    ["/r/app/cards/T-0012.md", card("T-0012")],
    ["/r/app/cards/T-0014.md", card("T-0014")],
  ]);
  const at = (p: string) => p.replace(/^[A-Z]:/i, "").replaceAll("\\", "/");
  const out: string[] = [];
  const err: string[] = [];
  const env: AskEnv = {
    fs: {
      readText: (p) => {
        const t = files.get(at(p));
        return t === undefined
          ? Promise.reject(new Error("ENOENT"))
          : Promise.resolve(t);
      },
      listDir: (p) =>
        Promise.resolve(
          [...files.keys()]
            .filter((f) => f.startsWith(`${at(p)}/`))
            .map((f) => f.slice(at(p).length + 1)),
        ),
    },
    git: {
      run: (a) =>
        Promise.resolve({
          code: a[0] === "log" ? 0 : 1,
          stdout: "",
          stderr: "",
          timedOut: false,
        }),
    },
    store: {
      readText: (p) => Promise.resolve(files.get(at(p))),
      writeAtomic: () => Promise.reject(new Error("only ever adds")),
      appendText: (p, t) =>
        Promise.resolve(void files.set(at(p), (files.get(at(p)) ?? "") + t)),
    },
    out: (t) => out.push(t),
    err: (t) => err.push(t),
    alive: () => o.alive ?? true,
  };
  const asked = () =>
    (files.get("/r/app/.operatari/requests.ndjson") ?? "")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { env, out, err, asked };
}

describe("operatari add", () => {
  it("shows what the card would delay, and adds nothing without --go", async () => {
    const w = world();
    expect(await runAdd("T-0001", "/r/app", {}, w.env)).toBe(0);
    expect(w.out.join("")).toContain(
      "T-0001: starts once the 3 card(s) still open have finished (T-0011, T-0012, T-0013); it delays none of them",
    );
    expect(w.out.join("")).toContain("nothing added yet");
    expect(w.asked()).toEqual([]);
  });

  it("asks the run for it with --go, first with --now", async () => {
    const w = world();
    expect(
      await runAdd("T-0001", "/r/app", { go: true, now: true }, w.env),
    ).toBe(0);
    expect(w.asked()).toMatchObject([
      {
        run: "run-1",
        type: "add",
        now: true,
        cards: [{ cardId: "T-0001", cardPath: "cards/T-0001.md" }],
      },
    ]);
  });

  it("takes a held card again, but not one that waits, or one not approved", async () => {
    const w = world();
    expect(await runAdd("T-0014", "/r/app", { go: true }, w.env)).toBe(0);
    expect(await runAdd("T-0012", "/r/app", { go: true }, w.env)).toBe(1);
    expect(await runAdd("T-0003", "/r/app", { go: true }, w.env)).toBe(1);
    expect(w.asked()).toHaveLength(1);
    expect(w.err.join("")).toContain("T-0012 is in this run already");
    expect(w.err.join("")).toContain("T-0003 is not approved");
  });

  it("refuses when no run is going, or it crashed", async () => {
    const ended = world({ run: state({ status: "complete" }) });
    expect(await runAdd("T-0001", "/r/app", { go: true }, ended.env)).toBe(1);
    const crashed = world({ alive: false });
    expect(await runAdd("T-0001", "/r/app", { go: true }, crashed.env)).toBe(1);
    expect(crashed.err.join("")).toContain("--resume --go");
    expect([...ended.asked(), ...crashed.asked()]).toEqual([]);
  });
});

describe("delayLines with now", () => {
  it("names the cards that wait for its files, and the ones that lose a lane", () => {
    const said = delayLines(
      state(),
      loopCard("T-0001", { filesInScope: ["src/T-0012/"] }),
      true,
    );
    expect(said).toEqual([
      "T-0001: starts right away, in a free lane",
      "  delays T-0012: the same files, so each waits until T-0001 has finished",
      "  takes a lane that 1 waiting card(s) would otherwise get (T-0013)",
    ]);
  });

  it("says which card it has to wait for itself", () => {
    const [first] = delayLines(
      state(),
      loopCard("T-0001", { filesInScope: ["src/T-0011/a.ts"] }),
      true,
    );
    expect(first).toContain("starts after T-0011");
  });
});

describe("operatari finish", () => {
  it("asks the run to finish what it is on", async () => {
    const w = world();
    expect(await runFinish("/r/app", w.env)).toBe(0);
    expect(w.asked()).toEqual([{ run: "run-1", type: "finish" }]);
    expect(w.out.join("")).toContain("finishes T-0011, then stops");
  });
});
