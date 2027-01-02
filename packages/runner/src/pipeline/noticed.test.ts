import { describe, expect, it } from "vitest";

import { createNoticer } from "./noticed.js";

const LONG = `src/day.ts:43: ${"a meeting past midnight, ".repeat(12)}pass its end as well`;
const LIST = `# Bugs and leftovers

- [T-0001, reviewer, 2027-01-01] ${LONG}
  Decision:
- [T-0002, builder, 2027-01-01] The header is one pixel off.
  Decision: drop
- [T-0003, builder, 2027-01-01] T-0005 has to read the folder again.
  Decision:
- [T-0004, builder, 2027-01-01] T-00051 is another card.
  Decision:
`;

const brief = (dependsOn?: string[], list: string | undefined = LIST) =>
  createNoticer(
    {
      emit: () => undefined,
      fs: {
        readText: () =>
          list === undefined
            ? Promise.reject(new Error("no file"))
            : Promise.resolve(list),
      } as never,
    },
    {
      cardId: "T-0005",
      cardPath: "cards/T-0005.md",
      repoPath: "/r",
      ...(dependsOn ? { dependsOn } : {}),
    },
    "/w",
  ).known();

const parts = (text: string) => {
  const [mine = "", rest = ""] = text.split("The owner's list has these");
  return { mine, rest };
};

describe("what a card's brief says others noticed", () => {
  it("gives the notes of the cards it builds on in full, and asks it to heed them", async () => {
    const { mine, rest } = parts(await brief(["T-0001"]));
    expect(mine).toContain("this card has to get it right");
    expect(mine).toContain("pass its end as well");
    expect(rest).not.toContain("midnight");
  });

  it("gives a note that names the card, whoever wrote it, and no other card's", async () => {
    const { mine, rest } = parts(await brief());
    expect(mine).toContain("T-0005 has to read the folder again.");
    expect(mine).not.toContain("T-00051");
    expect(rest).toContain("T-00051 is another card.");
    expect(rest).toContain("one pixel off");
  });

  it("says nothing when nobody noticed anything", async () => {
    expect(await brief(["T-0001"], "# Bugs and leftovers\n")).toBe("");
  });
});
