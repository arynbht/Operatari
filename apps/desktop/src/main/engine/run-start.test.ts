// The shell starts, carries on and stops real runs: Operatari's own command, real
// git, and a stand-in for `claude` (test/real-run-fixture.ts), so nothing is spent.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CLI, realRun, type RealRun } from "../../../test/real-run-fixture";
import { readRun } from "../kit/run";
import { RunProcesses } from "../kit/run-process";
import { saveRunAnswer } from "./run-answer";
import { runEnv, RunStarter } from "./run-start";

const A = { id: "T-0001", title: "feat: the export button" };
const B = {
  id: "T-0002",
  title: "feat: the CSV writer",
  dependsOn: ["T-0001"],
};

let w: RealRun;
afterEach(() => {
  vi.unstubAllEnvs();
  w.remove();
});

function world(...cards: Parameters<typeof realRun>[0]) {
  w = realRun(cards);
  for (const [name, value] of Object.entries(w.env)) vi.stubEnv(name, value);
  const processes = new RunProcesses();
  return { processes, runs: new RunStarter(["node", CLI], processes) };
}

const view = () => readRun(w.repo);
const until = async (what: () => Promise<boolean>) => {
  for (const end = Date.now() + 40_000; !(await what());) {
    if (Date.now() > end)
      throw new Error(
        `never happened; the run said: ${readFileSync(join(w.repo, ".operatari/shell-run.log"), "utf8")}`,
      );
    await new Promise((r) => setTimeout(r, 100));
  }
};
/** Its state says so first: the runner still writes the report and the log before it exits. */
const finished = () =>
  until(
    async () => ((await view())?.status ?? "running") !== "running" && !going(),
  );
const going = () =>
  execFileSync("ps", ["-A", "-ww", "-o", "args="], {
    encoding: "utf8",
  }).includes(w.repo);

/** Only a question is left, so the run stays open for its answer. */
const waiting = () =>
  until(async () => (await view())?.waitingFor !== undefined);

async function planOf(runs: RunStarter, resume = false) {
  const planned = await runs.plan(w.repo, resume);
  if (!planned.ok) throw new Error(planned.reason);
  return planned.plan;
}

describe.skipIf(process.platform === "win32")(
  "a run from the shell",
  { timeout: 90_000 },
  () => {
    it("shows the plan, then runs it to the end without a terminal", async () => {
      const { runs } = world(A, B);
      const plan = await planOf(runs);
      expect(plan).toMatchObject({
        base: "develop",
        blocked: null,
        drops: [],
        notes: [],
        cards: [
          { ...A, delivers: "merge", after: [] },
          { id: B.id, title: B.title, delivers: "merge", after: ["T-0001"] },
        ],
      });
      expect(plan.setup).toContainEqual({
        part: "rules",
        say: expect.stringContaining("The guard that keeps an agent"),
      });
      expect(existsSync(join(w.repo, ".operatari/run.json"))).toBe(false);

      expect(await runs.start(w.repo, plan)).toEqual({ ok: true });
      await finished();
      expect((await view())?.cards.map((c) => c.step)).toEqual([
        "merged",
        "merged",
      ]);
      expect(w.git("show", "origin/develop:src/T-0002.ts")).toContain("built");
    });

    it("says so when cards that pass alone break the merged code", async () => {
      const { runs } = world(A, B);
      // Fails once both cards are in, which neither card's own checks can see.
      writeFileSync(
        join(w.repo, "full.cjs"),
        `const { existsSync } = require("node:fs");
if (["T-0001", "T-0002"].every((id) => existsSync("src/" + id + ".ts"))) {
  console.log("FAIL the timer stops");
  process.exit(1);
}`,
      );
      const path = join(w.repo, "operatari.json");
      const config = JSON.parse(readFileSync(path, "utf8")) as {
        commands: object;
      };
      writeFileSync(
        path,
        JSON.stringify({
          ...config,
          commands: { ...config.commands, full: ["node", "full.cjs"] },
          fullCheckEvery: 1,
        }),
      );
      w.git("add", "-A");
      w.git("commit", "-q", "-m", "chore: a full check");
      w.git("push", "-q", "origin", "develop");

      await runs.start(w.repo, await planOf(runs));
      await finished();
      const run = await view();
      expect(run?.cards.map((c) => c.step)).toEqual(["merged", "merged"]);
      expect(run?.broken).toContain("T-0002");
      const report = readFileSync(
        join(w.repo, ".operatari/run-report.md"),
        "utf8",
      );
      expect(report).toContain("Full check on the merged code: FAILED");
      expect(report).toContain("FAIL the timer stops");
      expect(w.git("worktree", "list").split("\n")).toHaveLength(1);
    });

    it("carries a held card on with the answer given in the shell", async () => {
      const { runs } = world(A);
      w.tell("ask-T-0001");
      await runs.start(w.repo, await planOf(runs));
      await waiting();
      // It would stay open for the answer: this one ends first and is resumed.
      expect(await runs.stop(w.repo, true)).toEqual({ ok: true });
      await finished();
      const question = (await view())?.cards[0]?.held?.detail ?? "";
      expect(question).toContain("Is the footer");
      // A fresh start would rebuild the card, so its plan says what goes.
      expect((await planOf(runs)).drops).toEqual(["T-0001"]);
      const unanswered = await runs.plan(w.repo, true);
      expect(unanswered).toMatchObject({ ok: false });

      await saveRunAnswer(w.repo, {
        cardId: "T-0001",
        question,
        answer: { text: "The site's.", files: [] },
      });
      const plan = await planOf(runs, true);
      expect(plan.cards).toMatchObject([{ id: "T-0001", answered: true }]);
      expect(await runs.start(w.repo, plan)).toEqual({ ok: true });
      await finished();
      expect((await view())?.cards[0]?.step).toBe("merged");
    });

    it("takes the answer given in the shell while it is going, with no restart", async () => {
      const { runs } = world(A);
      w.tell("ask-T-0001");
      await runs.start(w.repo, await planOf(runs));
      await waiting();
      const run = await view();
      expect(run).toMatchObject({ status: "running", waitingFor: ["T-0001"] });
      await saveRunAnswer(w.repo, {
        cardId: "T-0001",
        question: run?.cards[0]?.held?.detail ?? "",
        answer: { text: "The site's.", files: [] },
      });
      await finished();
      expect((await view())?.cards[0]?.step).toBe("merged");
      expect((await view())?.runId).toBe(run?.runId);
    });

    it("refuses a second run, stops the first, and carries it on", async () => {
      const { runs, processes } = world(A);
      w.tell("wait");
      const plan = await planOf(runs);
      const both = await Promise.all([
        runs.start(w.repo, plan),
        runs.start(w.repo, plan),
      ]);
      expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
      await until(async () => (await view())?.cards[0]?.step === "building");
      expect(await runs.start(w.repo, plan)).toMatchObject({
        ok: false,
        reason: expect.stringContaining("still going") as string,
      });

      expect(await runs.stop(w.repo)).toEqual({ ok: true });
      const alive = (repo: string, at: string | null) =>
        processes.alive(repo, at);
      expect(await readRun(w.repo, null, alive)).toMatchObject({
        status: "stopped",
        stopReason: "its process ended before it finished",
        cards: [{ step: "stopped" }],
      });
      expect(await runs.stop(w.repo)).toMatchObject({ ok: false });

      w.tell("wait", false);
      expect(await runs.start(w.repo, await planOf(runs, true))).toEqual({
        ok: true,
      });
      await finished();
      expect((await readRun(w.repo, null, alive))?.cards[0]?.step).toBe(
        "merged",
      );
    });

    it("starts nothing when the cards changed after the plan was shown", async () => {
      const { runs } = world(A);
      const plan = await planOf(runs);
      w.writeCard({ ...B, dependsOn: [] });
      expect(await runs.start(w.repo, plan)).toMatchObject({
        ok: false,
        plan: { cards: [{ id: "T-0001" }, { id: "T-0002" }] },
      });
      expect(existsSync(join(w.repo, ".operatari/run.json"))).toBe(false);
    });

    it("says why there is no plan", async () => {
      const { runs, processes } = world();
      expect(await runs.plan(w.repo, false)).toEqual({
        ok: false,
        reason: "no cards to run",
      });
      expect(
        await new RunStarter(null, processes).plan(w.repo, false),
      ).toMatchObject({ reason: expect.stringContaining("pnpm build") });
    });
  },
);

describe("the run's environment", () => {
  it("leaves out what the window's own launch set", () => {
    w = realRun([]);
    expect(
      runEnv({ PATH: "/bin", ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "x" }),
    ).toEqual({ PATH: "/bin" });
  });
});
