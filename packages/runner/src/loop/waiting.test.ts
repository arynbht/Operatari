import { describe, expect, it } from "vitest";

import type { Outcome } from "../pipeline/types.js";
import { laneCard, laneInput, laneWorld, MIN } from "./lane-fakes.js";
import { runLoop } from "./run-loop.js";
import type { LoopCard, LoopInput } from "./types.js";

// Cards that wait: each is read again before it starts, and one held for another card
// goes on once that card is done, in this run or outside it.

const held: Outcome = { kind: "held", reason: "review-blocked", detail: "x" };
const asks: Outcome = {
  kind: "held",
  reason: "builder-question",
  detail: "Which colour?",
};

/** A card as `/card` writes one, short. */
const file = (id: string, scope: string, extra = "") => `---
format: 2
id: ${id}
status: ready
risk: low
branch: card/${id}
held_by: nobody
created: 2027-01-01
source: prompt
---

# ${id} · A card

## Why

Because.

## Assumptions

- none

## Acceptance criteria

- [ ] A1: it works${extra} · check: \`pnpm test\`

## Files in scope

- \`${scope}\`

## Out of scope

- none

## Constraints

- none

## Skills

- none

## Stop and ask

- none

## Next step

Start.

## Decisions

- none

## Questions for me

- none

## Parked

- none

## Done

- [ ] All criteria ticked
`;

function world(o: Parameters<typeof laneWorld>[0] = {}) {
  const doneOutside = new Set<string>();
  const w = laneWorld({
    ...o,
    git: [
      [
        (a) =>
          a[0] === "cat-file" &&
          [...doneOutside].some((id) => a[2] === `develop:cards/done/${id}.md`),
        { code: 0 },
      ],
    ],
  });
  const cardFiles = new Map<string, string>();
  w.deps.pipeline.fs.readText = (p) => {
    const text = cardFiles.get(p);
    return text ? Promise.resolve(text) : Promise.reject(new Error("none"));
  };
  const built: LoopCard[] = [];
  const runCard = w.deps.runCardFn!;
  w.deps.runCardFn = (d, i) => {
    built.push({ ...laneCard(i.cardId), filesInScope: i.filesInScope });
    return runCard(d, i);
  };
  return {
    ...w,
    doneOutside,
    cardFiles,
    scopeOf: (id: string) => built.find((c) => c.cardId === id)?.filesInScope,
    at: (min: number, act: () => void) =>
      void w.clock.sleep(min * MIN).then(act),
    run: (cards: LoopCard[], over: Partial<LoopInput> = {}) =>
      w.clock.run(
        runLoop(w.deps, laneInput(cards, { runId: "run-1", ...over })),
      ),
  };
}

const fromFile = (id: string, scope: string): LoopCard =>
  laneCard(id, { cardText: file(id, scope), filesInScope: [scope] });

describe("a card that changed while it waited", () => {
  it("is built as it reads now", async () => {
    const w = world();
    const path = "/r/app/cards/T-0002.md";
    w.cardFiles.set(path, file("T-0002", "src/b/"));
    w.at(5, () => w.cardFiles.set(path, file("T-0002", "src/other/", " well")));
    await w.run([laneCard("a"), fromFile("T-0002", "src/b/")], { lanes: 1 });
    expect(w.scopeOf("T-0002")).toEqual(["src/other/"]);
    expect(JSON.stringify(w.events)).toContain("the new text is used");
  });

  it("waits for a card that is going when it now names the same files", async () => {
    const w = world({ minutes: { a: 30, b: 10, c: 10 } });
    const path = "/r/app/cards/T-0003.md";
    w.cardFiles.set(path, file("T-0003", "src/c/"));
    w.at(5, () => w.cardFiles.set(path, file("T-0003", "src/a/")));
    await w.run([laneCard("a"), laneCard("b"), fromFile("T-0003", "src/c/")], {
      lanes: 2,
    });
    expect(w.span("T-0003")?.from).toBeGreaterThanOrEqual(w.span("a")?.to ?? 0);
  });

  it("is refused, not built on its old text, when it no longer reads as a card", async () => {
    const texts: string[] = [];
    const w = world({
      preflight: (i) => {
        texts.push(i.cardText);
        return { ok: true, results: [] };
      },
    });
    w.cardFiles.set("/r/app/cards/a.md", "half a card");
    await w.run([fromFile("a", "src/a/")]);
    expect(texts).toEqual(["half a card"]);
  });
});

describe("a card held for another card", () => {
  const parent = () => laneCard("a", { dependsOn: ["z"] });

  it("goes on when that card is merged outside the run", async () => {
    const w = world({ minutes: { a: 10, b: 30, c: 10 } });
    w.at(20, () => w.doneOutside.add("z"));
    const sum = await w.run([parent(), laneCard("b"), laneCard("c")], {
      live: { stayOpen: true },
    });
    expect(w.span("a")?.from).toBeGreaterThanOrEqual(20 * MIN);
    expect(sum.cards.every((c) => c.outcome.kind === "merged")).toBe(true);
  });

  it("takes the cards behind it along", async () => {
    // The question keeps the run open until it is answered.
    const outcomes: Record<string, Outcome> = { q: asks };
    const w = world({ outcomes });
    w.at(20, () => w.doneOutside.add("z"));
    w.at(60, () => {
      const list = "/r/app/.operatari/questions.md";
      const text = w.files.get(list) ?? "";
      outcomes["q"] = { kind: "merged", sha: "m2" };
      w.files.set(list, text.replace("Answer:", "Answer: blue"));
    });
    const sum = await w.run(
      [parent(), laneCard("b", { dependsOn: ["a"] }), laneCard("q")],
      { live: { stayOpen: true } },
    );
    expect(w.order()).toEqual(["q", "a", "b", "q"]);
    expect(sum.cards.map((c) => c.outcome.kind)).toEqual([
      "merged",
      "merged",
      "merged",
    ]);
  });

  it("goes on when the held card itself was finished by hand", async () => {
    const w = world({ outcomes: { a: held }, minutes: { a: 5, c: 40 } });
    w.at(20, () => w.doneOutside.add("a"));
    const sum = await w.run(
      [laneCard("a"), laneCard("b", { dependsOn: ["a"] }), laneCard("c")],
      { live: { stayOpen: true } },
    );
    expect(sum.cards.find((c) => c.cardId === "b")?.outcome.kind).toBe(
      "merged",
    );
  });

  it("stays held while that card isn't done", async () => {
    const w = world({ minutes: { b: 30 } });
    const sum = await w.run([parent(), laneCard("b")], {
      live: { stayOpen: true },
    });
    expect(sum.cards[0]?.outcome).toMatchObject({ reason: "parent-held" });
  });
});
