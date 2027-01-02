import { describe, expect, it } from "vitest";

import { checkCleanCheckout } from "./checks.js";
import { fakeDeps } from "./fakes.js";

const status = (stdout: string) =>
  checkCleanCheckout(fakeDeps({ git: { stdout } }), "/r/app");

describe("clean-checkout and the runner's own state", () => {
  it("passes when only .operatari/ is untracked", async () => {
    expect((await status("?? .operatari/\n")).status).toBe("pass");
  });
  it("still fails on a real change next to .operatari/", async () => {
    const r = await status("?? .operatari/\n M src/a.ts\n");
    expect(r.status).toBe("fail");
    expect(r.reason).toContain("1 uncommitted change(s), first:  M src/a.ts");
  });
  it("does not ignore lookalikes or tracked changes inside .operatari/", async () => {
    expect((await status("?? .operatari-old/\n")).status).toBe("fail");
    expect((await status("?? x/.operatari/\n")).status).toBe("fail");
    expect((await status(" M .operatari/run.json\n")).status).toBe("fail");
    expect((await status("?? .operatari\n")).status).toBe("fail");
  });
});
