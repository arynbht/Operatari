import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { countOf, find, STAGES } from "./disciplines";

const all = STAGES.flatMap((s) => s.disciplines);
const skills = all.flatMap((d) => d.skills);

describe("the list of disciplines", () => {
  it("names each discipline once, each with two to four skills", () => {
    expect(new Set(all.map((d) => d.name)).size).toBe(all.length);
    for (const d of all) {
      expect(d.skills.length, d.name).toBeGreaterThanOrEqual(2);
      expect(d.skills.length, d.name).toBeLessThanOrEqual(4);
    }
  });

  it("calls a skill yours only when skills/ has it", () => {
    const yours = skills.filter((s) => s.state === "yours");
    expect(yours.length).toBeGreaterThan(0);
    for (const s of yours) {
      const file = `../../../../../skills/${s.library}/SKILL.md`;
      expect(
        existsSync(fileURLToPath(new URL(file, import.meta.url))),
        s.library,
      ).toBe(true);
    }
  });

  it("links every skill to add to GitHub, where the shell may send you", () => {
    for (const s of skills)
      if (s.state === "to-add")
        expect(s.url, s.name).toMatch(/^https:\/\/github\.com\//);
      else expect(s.url, s.name).toBeUndefined();
  });
});

describe("find", () => {
  const names = (search: string, show: Parameters<typeof find>[1] = "all") =>
    find(search, show).flatMap((s) => s.disciplines.map((d) => d.name));

  it("lists everything until you type", () => {
    expect(names("  ")).toHaveLength(all.length);
  });

  it("finds a discipline by a skill's name, in any case", () => {
    expect(names("STRIPE-best")).toEqual(["Payments"]);
  });

  it("needs every word, and leaves out the stages with nothing", () => {
    expect(names("stripe invoices")).toEqual(["Payments"]);
    expect(find("stripe", "all")).toHaveLength(1);
    expect(find("no such thing", "all")).toEqual([]);
  });

  it("narrows to what needs another person, or a skill nobody has written", () => {
    expect(names("", "person")).toHaveLength(countOf("person"));
    expect(names("", "person")).toContain("Contracts and ownership");
    expect(names("", "person")).not.toContain("Payments");
    expect(names("", "to-write")).toContain("Installed desktop apps");
  });
});
