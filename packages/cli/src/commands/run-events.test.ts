import { describe, expect, it } from "vitest";

import { eventLine } from "./run-events.js";

describe("the line a run prints as an agent starts", () => {
  it("names the model, and the skills it was given only when there are some", () => {
    const started = {
      type: "agent-started",
      cardId: "T-1",
      role: "builder",
      model: "sonnet",
      effort: "medium",
    } as const;
    expect(eventLine({ ...started, skills: ["ui/taste", "ui/redesign"] })).toBe(
      "T-1: builder started on sonnet (skills: ui/taste, ui/redesign)",
    );
    expect(eventLine(started)).toBe("T-1: builder started on sonnet");
  });
});
