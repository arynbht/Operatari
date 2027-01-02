import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createProcessRunner,
  type ProcessRunner,
} from "@arynbht/operatari-runner";
import { afterEach, beforeEach, expect, it } from "vitest";

import { SetupCheck } from "./health";

const APP = fileURLToPath(new URL("../../../", import.meta.url));

let repo: string;
beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), "setup-check-"));
  await writeFile(join(repo, "operatari.json"), "{}");
});
afterEach(() => rm(repo, { recursive: true, force: true }));

function counted(): { proc: ProcessRunner; runs: () => number } {
  const real = createProcessRunner();
  let n = 0;
  return {
    proc: {
      run: (spec) => {
        n += 1;
        return real.run(spec);
      },
    },
    runs: () => n,
  };
}

it("says which /setup part settles what no longer fits", async () => {
  const view = await new SetupCheck(APP).read(repo);
  if (!view.ok) throw new Error(view.reason);
  expect(view.gaps.map((g) => g.part)).toContain("rules");
});

it("compares a repo once at a time, and again when asked later", async () => {
  const { proc, runs } = counted();
  const check = new SetupCheck(APP, proc);
  const [a, b] = await Promise.all([check.read(repo), check.read(repo)]);
  expect(a).toBe(b);
  expect(runs()).toBe(1);
  await check.read(repo);
  expect(runs()).toBe(2);
});
