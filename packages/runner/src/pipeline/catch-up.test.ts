import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { createGitRunner } from "../preflight/git.js";
import { claudeJson, fakePipelineDeps, fakeProc } from "./fakes.js";
import { runCard } from "./run-card.js";
import type { CardRunInput } from "./types.js";
import { worktreePath } from "./worktree.js";

// A card held on a question while others merge carries on from the newest code. With real
// git, since what matters is what a merge leaves behind.

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });

async function commit(cwd: string, file: string, text: string) {
  await writeFile(join(cwd, file), text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", file);
}

/** T-1 stopped with `a.ts` changed, and develop has since changed `moved`. */
async function heldBehind(moved: string) {
  const root = await mkdtemp(join(tmpdir(), "rachetari-catch-"));
  dirs.push(root);
  git(root, "init", "-q", "--bare", "-b", "develop", "hub.git");
  git(root, "clone", "-q", "hub.git", "app");
  const repo = join(root, "app");
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "user.name", "t");
  git(repo, "config", "core.autocrlf", "false");
  git(repo, "checkout", "-q", "-B", "develop");
  await commit(repo, "a.ts", "one\n");
  const wt = worktreePath(repo, "T-1");
  git(repo, "worktree", "add", "-q", "-b", "card/T-1", wt);
  await commit(wt, "a.ts", "card\n");
  await commit(repo, moved, "newer\n");
  git(repo, "push", "-q", "-u", "origin", "develop");
  return { repo, wt };
}

async function carryOn(
  repo: string,
  build: (cwd: string, brief: string) => Promise<void>,
  why: Pick<CardRunInput, "answers" | "carryOn"> = {
    answers: [{ question: "Which?", answer: "the first" }],
  },
) {
  const { proc } = fakeProc(() => ({}));
  const run: typeof proc.run = async (s) => {
    if (s.bin !== "claude") return proc.run(s);
    const review = s.input?.includes("Commit to review");
    if (!review) await build(s.cwd, s.input ?? "");
    const verdict = JSON.stringify({ approved: true, findings: [] });
    return {
      code: 0,
      stdout: claudeJson({ result: review ? verdict : "built" }),
      stderr: "",
      timedOut: false,
    };
  };
  const input: CardRunInput = {
    repoPath: repo,
    cardId: "T-1",
    cardPath: "cards/T-1.md",
    filesInScope: ["a.ts"],
    gate: "low",
    platform: "linux",
    config: { riskPaths: {} },
    ...why,
  };
  return runCard(fakePipelineDeps(createGitRunner(), { run }), input);
}

describe("a held card behind newer code", () => {
  it("has that code before its builder starts, and merges", async () => {
    const { repo } = await heldBehind("b.ts");
    const seen: string[] = [];
    const r = await carryOn(repo, async (cwd, brief) => {
      seen.push(await readFile(join(cwd, "b.ts"), "utf8"), brief);
    });
    expect(seen[0]).toBe("newer\n");
    expect(seen[1]).not.toContain("conflict");
    expect(r.outcome.kind).toBe("merged");
  });

  it("has its builder settle a conflict, then merges", async () => {
    const { repo } = await heldBehind("a.ts");
    const r = await carryOn(repo, async (cwd, brief) => {
      expect(brief).toContain("these files conflict: a.ts");
      await writeFile(join(cwd, "a.ts"), "card and newer\n");
      git(cwd, "add", "-A");
      git(cwd, "commit", "-q", "--no-edit");
    });
    expect(r.outcome.kind).toBe("merged");
    expect(await readFile(join(repo, "a.ts"), "utf8")).toBe("card and newer\n");
  });

  it("is held when the builder leaves git's conflict marks in", async () => {
    const { repo } = await heldBehind("a.ts");
    const r = await carryOn(repo, () => Promise.resolve());
    expect(r.outcome).toMatchObject({ kind: "held", reason: "merge-conflict" });
  });
});

describe("a card whose builder ran out of time", () => {
  it("carries on from that builder's commits and unsaved files", async () => {
    const { repo, wt } = await heldBehind("b.ts");
    await writeFile(join(wt, "a.ts"), "card, half done\n");
    const seen: string[] = [];
    const r = await carryOn(
      repo,
      async (cwd, brief) => {
        seen.push(await readFile(join(cwd, "a.ts"), "utf8"), brief);
        await writeFile(join(cwd, "a.ts"), "card, done\n");
        git(cwd, "commit", "-qam", "done");
      },
      { carryOn: true },
    );
    expect(seen[0]).toBe("card, half done\n");
    expect(seen[1]).toContain("An earlier builder ran out of time");
    expect(r.outcome.kind).toBe("merged");
    expect(await readFile(join(repo, "a.ts"), "utf8")).toBe("card, done\n");
  });
});
