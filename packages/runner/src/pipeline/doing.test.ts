import { describe, expect, it } from "vitest";

import { doingIn, tellDoing } from "./doing.js";
import type { RunEvent } from "./types.js";

const use = (name: string, input: object) =>
  JSON.stringify({
    type: "assistant",
    message: { content: [{ type: "tool_use", name, input }] },
  });

describe("what an agent is doing", () => {
  it.each([
    ["Edit", { file_path: "/w/src/contact.tsx" }, "Editing contact.tsx"],
    ["Write", { file_path: "C:\\w\\form.css" }, "Writing form.css"],
    ["Grep", { pattern: "x" }, "Searching the code"],
    ["Bash", { command: "pnpm test -- form" }, "Running tests"],
    ["Bash", { command: "npx tsc --noEmit" }, "Checking types"],
  ])("says %s in a few words", (tool, input, said) => {
    expect(doingIn(use(tool, input))).toBe(said);
  });

  it("never shows a command it doesn't know: it may hold a secret", () => {
    const line = use("Bash", { command: "curl -H 'Authorization: abc' x" });
    expect(doingIn(line)).toBe("At work");
  });

  it("takes a line that comes in pieces, and says each thing once", () => {
    const seen: RunEvent[] = [];
    const tell = tellDoing((e) => seen.push(e), "T-1", "builder");
    const text = `${use("Read", { file_path: "a.ts" })}\n${use("Read", { file_path: "a.ts" })}\nnot json "tool_use"\n${use("Edit", { file_path: "a.ts" })}\n`;
    for (let i = 0; i < text.length; i += 7) tell(text.slice(i, i + 7));
    expect(seen.map((e) => "text" in e && e.text)).toEqual([
      "Reading a.ts",
      "Editing a.ts",
    ]);
  });
});
