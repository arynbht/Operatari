import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ProcessResult, ProcessSpec } from "./pipeline/types.js";
import { readSetup } from "./setup-gaps.js";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "setup-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function kitIn(...path: string[]): string {
  const dir = join(root, ...path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "drift.mjs"), "");
  return join(dir, "drift.mjs");
}

async function read(said: Partial<ProcessResult>) {
  const ran: ProcessSpec[] = [];
  const result = await readSetup(
    {
      run: (spec) => {
        ran.push(spec);
        return Promise.resolve({
          code: 0,
          stdout: "",
          stderr: "",
          timedOut: false,
          ...said,
        });
      },
    },
    "/repo",
    {
      checkout: join(root, "checkout"),
      node: "node",
      env: { OPERATARI_KIT_TARGET: join(root, "home") },
    },
  );
  return { result, ran };
}

const gap = { part: "ci", ids: ["ci:none"], say: "GitHub checks nothing" };

describe("what the setup lacks", () => {
  it("is what the kit's script found, though it exits 1 for it", async () => {
    kitIn("home", "skills", "setup");
    const { result } = await read({
      code: 1,
      stdout: JSON.stringify({ status: "ok", found: [gap] }),
    });
    expect(result).toEqual({ ok: true, gaps: [gap] });
  });

  it("is read with the checkout's own script before the installed one", async () => {
    kitIn("home", "skills", "setup");
    const own = kitIn("checkout", "kit", "setup");
    const { ran } = await read({});
    expect(ran[0]?.args[0]).toBe(own);
  });
});

describe("a setup that can't be compared is never said to fit", () => {
  it("with no kit on the machine", async () => {
    const { result, ran } = await read({});
    expect(result).toEqual({
      ok: false,
      reason: "this machine's kit is missing, or too old to compare",
    });
    expect(ran).toEqual([]);
  });

  it.each<[string, Partial<ProcessResult>, string]>([
    ["too slow", { timedOut: true }, "comparing them took too long"],
    [
      "no Node",
      { code: 1, stderr: "spawn node ENOENT" },
      "the comparison failed (spawn node ENOENT)",
    ],
    ["not JSON", { stdout: "hello" }, "the comparison failed"],
    [
      "no settings file",
      { stdout: JSON.stringify({ status: "not set up", found: [] }) },
      "the project has no operatari.json yet",
    ],
    [
      "a settings file that can't be read",
      {
        code: 2,
        stdout: JSON.stringify({
          status: "error",
          lines: ["operatari.json is not a JSON object, left as it is."],
          found: [],
        }),
      },
      "operatari.json is not a JSON object, left as it is",
    ],
  ])("when it's %s", async (_what, said, reason) => {
    kitIn("home", "skills", "setup");
    expect((await read(said)).result).toEqual({ ok: false, reason });
  });
});
