import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { RunEvent } from "../pipeline/types.js";
import { bugsPath, undecidedBugs } from "../pipeline/bugs-file.js";
import { createBugList } from "./bugs.js";
import { createFileStore } from "./store.js";

let repo: string;
beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), "bugs-"));
});
afterEach(() => rm(repo, { recursive: true, force: true }));

const noticed = (text: string, by: "builder" | "reviewer" = "builder") =>
  ({ type: "noticed", cardId: "T-1", by, text }) satisfies RunEvent;
const list = () =>
  createBugList({
    store: createFileStore(),
    repoPath: repo,
    now: () => Date.UTC(2026, 11, 27),
  });
const file = () => readFile(bugsPath(repo), "utf8");

describe("the bugs file", () => {
  it("lists each thing noticed once, with room for the owner's decision", async () => {
    const bugs = list();
    bugs.event(noticed("The timer stops\n  when the phone locks"));
    bugs.event(noticed("src/a.ts:3: the date is wrong", "reviewer"));
    bugs.event(noticed("The timer stops when the phone locks"));
    bugs.event({ type: "note", cardId: "T-1", detail: "quiet" });
    await bugs.flush();
    const text = await file();
    expect(text).toMatch(/^# Bugs and leftovers\n/);
    expect(text).toContain(
      "- [T-1, builder, 2026-12-27] The timer stops when the phone locks\n  Decision:\n",
    );
    expect(undecidedBugs(text)).toEqual([
      "[T-1, builder, 2026-12-27] The timer stops when the phone locks",
      "[T-1, reviewer, 2026-12-27] src/a.ts:3: the date is wrong",
    ]);
  });

  it("keeps what the owner wrote when a later run adds to it", async () => {
    const first = list();
    first.event(noticed("one"));
    first.event(noticed("two"));
    await first.flush();
    // As an editor on Windows saves it.
    const mine = (await file())
      .replace("one\n  Decision:", "one\n  Decision: drop")
      .replaceAll("\n", "\r\n");
    await writeFile(bugsPath(repo), mine);
    const next = list();
    next.event(noticed("one"));
    next.event(noticed("three"));
    await next.flush();
    const text = await file();
    expect(text.startsWith(mine)).toBe(true);
    expect(undecidedBugs(text).map((b) => b.split("] ")[1])).toEqual([
      "two",
      "three",
    ]);
  });

  it("does not fail the run when it can't be written", async () => {
    const bugs = createBugList({
      store: {
        ...createFileStore(),
        appendText: () => Promise.reject(new Error("disk full")),
      },
      repoPath: repo,
      now: () => 0,
    });
    bugs.event(noticed("one"));
    await expect(bugs.flush()).resolves.toBeUndefined();
  });
});
