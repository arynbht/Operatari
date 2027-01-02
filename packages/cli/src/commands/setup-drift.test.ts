import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createProcessRunner,
  type ProcessRunner,
} from "@arynbht/operatari-runner";
import { describe, expect, it } from "vitest";

import { readSetupGaps } from "./setup-drift.js";

const folder = () => mkdtemp(join(tmpdir(), "gaps-"));

describe("what in the setup no longer fits", () => {
  it("is read with the kit's own comparison", async () => {
    const repo = await folder();
    await writeFile(join(repo, "operatari.json"), "{}");
    const gaps = await readSetupGaps(createProcessRunner(), repo, process.env);
    expect(gaps.map((g) => g.ids[0])).toContain("rules:guards");
  });

  it("is nothing for a repo that isn't set up, or when it can't be told", async () => {
    const repo = await folder();
    const proc = createProcessRunner();
    expect(await readSetupGaps(proc, repo, process.env)).toEqual([]);
    const broken: ProcessRunner = {
      run: () => Promise.reject(new Error("no")),
    };
    expect(await readSetupGaps(broken, repo, {})).toEqual([]);
  });
});
