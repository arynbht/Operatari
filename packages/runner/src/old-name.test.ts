import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { adoptOldState, configPath, machineHome } from "./old-name.js";

let repo = "";
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "operatari-old-"));
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

const write = (dir: string, file: string, text: string) => {
  mkdirSync(join(repo, dir), { recursive: true });
  writeFileSync(join(repo, dir, file), text);
};

describe("a repo set up as Rachetari", () => {
  it("has its settings read until the file is renamed", () => {
    expect(configPath(repo)).toBe(join(repo, "operatari.json"));
    write(".", "rachetari.json", "{}");
    expect(configPath(repo)).toBe(join(repo, "rachetari.json"));
    write(".", "operatari.json", "{}");
    expect(configPath(repo)).toBe(join(repo, "operatari.json"));
  });

  it("moves its run records once, and keeps them out of git", () => {
    write(".rachetari/shots/T-1", "a.png", "x");
    write(".rachetari", "run.json", "old run");
    expect(adoptOldState(repo)).toBeUndefined();
    expect(existsSync(join(repo, ".rachetari"))).toBe(false);
    const read = (f: string) =>
      readFileSync(join(repo, ".operatari", f), "utf8");
    expect(read("run.json")).toBe("old run");
    expect(read("shots/T-1/a.png")).toBe("x");
    expect(read(".gitignore")).toBe("*\n");
  });

  it("never writes over records already in the new folder", () => {
    write(".rachetari", "run.json", "old run");
    write(".operatari", "run.json", "new run");
    expect(adoptOldState(repo)).toBeUndefined();
    expect(readFileSync(join(repo, ".operatari/run.json"), "utf8")).toBe(
      "new run",
    );
    expect(readFileSync(join(repo, ".rachetari/run.json"), "utf8")).toBe(
      "old run",
    );
  });

  it("does nothing where there is nothing to move", () => {
    expect(adoptOldState(repo)).toBeUndefined();
    expect(existsSync(join(repo, ".operatari"))).toBe(false);
  });
});

describe("the machine's folder", () => {
  it("is the new one, else the old one where only that exists", () => {
    expect(machineHome({}, repo)).toBe(join(repo, ".operatari"));
    write(".rachetari", "machine.json", "{}");
    expect(machineHome({}, repo)).toBe(join(repo, ".rachetari"));
    write(".operatari", "machine.json", "{}");
    expect(machineHome({}, repo)).toBe(join(repo, ".operatari"));
  });

  it("follows the variable, by its new name first", () => {
    expect(machineHome({ RACHETARI_HOME: "/old" }, repo)).toBe("/old");
    expect(
      machineHome({ RACHETARI_HOME: "/old", OPERATARI_HOME: "/new" }, repo),
    ).toBe("/new");
  });
});
