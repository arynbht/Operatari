import { describe, expect, it } from "vitest";

import {
  detectDiffFindings,
  parseNameStatus,
} from "../../packages/runner/src/pipeline/diff.js";

import { currentDefaults } from "./operatari-defaults.mjs";
import { steersAgents } from "../../packages/runner/src/preflight/steers.js";
import { refusedByRun, riskTier } from "./templates/skills/plan/plan.mjs";

const auth = { auth: currentDefaults().riskPaths.auth as string[] };

/** The runner's matcher (picomatch, through the diff detectors). */
const runnerHits = (path: string) =>
  detectDiffFindings(parseNameStatus(`M\t${path}`), auth, [path]).length > 0;
/** /plan's matcher (plan.mjs), which sets a card's tier. */
const planHits = (path: string) => riskTier([path], auth).tier === "needs-you";

const AUTH_CODE = [
  "src/auth/session.ts",
  "lib/auth.ts",
  "server/oauth/callback.ts",
  "auth.ts",
  "src/next-auth.config.ts",
  "src/user.auth.ts",
  "src/auth-middleware.ts",
  "lib/oauth.ts",
];
const NOT_AUTH = [
  "src/author.ts",
  "docs/authoring.md",
  "src/authorize-button.tsx",
  "src/co-author.ts",
  "src/first_author.ts",
];

describe("the default auth risk path", () => {
  it.each(AUTH_CODE)("matches auth code: %s", (path) => {
    expect(runnerHits(path)).toBe(true);
    expect(planHits(path)).toBe(true);
  });
  it.each(NOT_AUTH)("leaves other words alone: %s", (path) => {
    expect(runnerHits(path)).toBe(false);
    expect(planHits(path)).toBe(false);
  });
});

describe("the default sign-in and money risk paths", () => {
  const { auth: signIn, money } = currentDefaults().riskPaths as Record<string, string[]>;
  const groups = { auth: signIn, money };
  const hits = (path: string) =>
    detectDiffFindings(parseNameStatus(`M\t${path}`), groups, [path]).length > 0 && riskTier([path], groups).tier === "needs-you";
  it.each(["src/app/sign-in/page.tsx", "pages/login.tsx", "server/billing/plan.ts", "src/server/payments.ts", "app/api/stripe/route.ts", "src/checkout/cart.ts"])(
    "keeps %s for the owner",
    (path) => expect(hits(path)).toBe(true),
  );
  it.each(["src/payload.ts", "src/design/tokens.ts", "src/git/checkout-branch.ts"])("leaves %s alone", (path) => expect(hits(path)).toBe(false));
});

describe("what steers the agents", () => {
  const plan = { riskPaths: { all: ["**"] } };
  it.each([".claude/settings.json", "app/.claude/agents/a.md", "CLAUDE.md", "AGENTS.md", ".mcp.json", "operatari.json"])(
    "is refused by the runner and named by /plan: %s",
    (path) => {
      expect(steersAgents(path)).toBe(true);
      expect(refusedByRun(plan)({ files: [path] })).toBe(true);
    },
  );
  it.each([".github/workflows/ci.yml", "package.json", "src/auth/a.ts"])("leaves %s to a run", (path) => {
    expect(steersAgents(path)).toBe(false);
    expect(refusedByRun(plan)({ files: [path] })).toBe(false);
  });
});
