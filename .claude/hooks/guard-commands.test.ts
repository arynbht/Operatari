import { describe, expect, it } from "vitest";

import { isVitest, ruleVerdict, startsVitest, verdict } from "./guard-commands.mjs";

const idle = () => false;
const busy = () => true;

describe("guard-commands: owner steps", () => {
  it("denies merging, marking ready and pushes to main", () => {
    expect(verdict("gh pr merge 12 --squash")).toBe("gh pr merge");
    expect(verdict("gh pr ready 12")).toBe("gh pr ready");
    expect(verdict("git push origin HEAD:main")).toBe("git push to main");
    expect(verdict("git push origin feature")).toBe("");
  });
});

describe("guard-commands: what runs and what is only text", () => {
  const MERGE = "gh pr merge 12";

  it("lets a command through that only mentions an owner's step", () => {
    for (const cmd of [
      `git commit -m "docs: never run ${MERGE}"`,
      `echo '${MERGE}; git push origin main' >> notes.md`,
      `rg -n "${MERGE}|git push origin main" docs`,
      `cat > rules.md <<'EOF'\nDon't run:\n${MERGE}\ngit push origin main\nEOF`,
      `git commit -m "$(cat <<'EOF'\nfix: it's the guard\n\n${MERGE} is refused\nEOF\n)"`,
      `pnpm lint # then ${MERGE}`,
      `grep -n 'x' a.txt && echo "grep -r foo ."`,
      "printf '%s' \"a (b) {c} & d\" | tee out.txt",
    ]) {
      expect(verdict(cmd), cmd).toBe("");
      expect(ruleVerdict(cmd, busy), cmd).toBe("");
    }
  });

  it("still sees one that runs, however it is wrapped", () => {
    for (const cmd of [
      `cd x && ${MERGE}`,
      `(${MERGE})`,
      `{ ${MERGE}; }`,
      `& {${MERGE}}`,
      `"gh" pr 'merge' 12`,
      `C:\\tools\\gh.exe pr merge 12`,
      `GH_TOKEN=x sudo ${MERGE}`,
      `bash -c "${MERGE}"`,
      `bash -lc 'cd x; ${MERGE}'`,
      `powershell -NoProfile -Command "${MERGE}"`,
      `bash -c "sh -c '${MERGE}'"`,
      `eval "${MERGE}"`,
      `iex "${MERGE}"`,
      `echo "$(${MERGE})"`,
      `echo "\`${MERGE}\`"`,
      `echo ${MERGE} | bash`,
      `echo "${MERGE}" | sh -s`,
      `bash <<'EOF'\n${MERGE}\nEOF`,
      `cat <<EOF\n$(${MERGE})\nEOF`,
      `cat > a.txt <<'EOF'\ntext\nEOF\n${MERGE}`,
      `git commit -m "it's done" && ${MERGE}`,
      `echo 2>&1; ${MERGE}`,
      `for i in 1 2; do ${MERGE}; done`,
      `if ok; then ${MERGE}; fi`,
      `node -e "require('child_process').execSync('${MERGE}')"`,
      "gh pr \\\n  merge 12",
      "gh pr `\n  merge 12",
    ])
      expect(verdict(cmd), cmd).toBe("gh pr merge");
  });

  it("refuses rather than guesses when a quote never closes", () => {
    expect(verdict(`echo "oops ; ${MERGE}`)).toBe("gh pr merge");
  });

  it("is quick on a long command", () => {
    const body = "it's a (long) {text} with `ticks` and $5\n".repeat(20_000);
    const from = Date.now();
    expect(verdict(`cat > a.md <<'EOF'\n${body}EOF\n${MERGE}`)).toBe(
      "gh pr merge",
    );
    expect(Date.now() - from).toBeLessThan(2000);
  });
});

describe("guard-commands: search rules (.claude/rules/search.md)", () => {
  it("refuses a recursive grep in any spelling", () => {
    for (const cmd of [
      "grep -r foo .",
      "grep -rn foo src",
      "grep -Rio foo .",
      "grep --recursive foo .",
      "cd x && grep -nr foo .",
      "bash -c 'grep -r foo ~/.claude'",
    ])
      expect(ruleVerdict(cmd, idle), cmd).toContain("recursive grep");
  });

  it("lets a grep over named files or a pipe through", () => {
    expect(ruleVerdict("grep -n foo src/a.ts", idle)).toBe("");
    expect(ruleVerdict("git log --oneline | grep fix", idle)).toBe("");
    expect(ruleVerdict("rg -n foo packages", idle)).toBe("");
  });

  it("refuses a repeat count of 100 or more, and allows two digits", () => {
    expect(ruleVerdict("rg -o '.{0,1500}token.{0,1500}' x.jsonl", idle)).toContain(
      "repeat count",
    );
    expect(ruleVerdict("grep -oE 'a{200}' f.txt", idle)).toContain("repeat count");
    expect(ruleVerdict("rg 'a{2,99}' src", idle)).toBe("");
    // The number belongs to what is written, not to what is searched for.
    expect(
      ruleVerdict("rg -n foo src; echo '{ 200 }' > size.json", idle),
    ).toBe("");
  });
});

describe("guard-commands: one test run at a time (.claude/rules/test-runs.md)", () => {
  it("knows the commands that start vitest", () => {
    expect(startsVitest("pnpm", ["test"])).toBe(true);
    expect(startsVitest("pnpm", ["exec", "vitest", "run"])).toBe(true);
    expect(startsVitest("npx", ["vitest", "run", "a.test.ts"])).toBe(true);
    expect(startsVitest("vitest", ["run"])).toBe(true);
    expect(startsVitest("pnpm", ["lint"])).toBe(false);
    expect(startsVitest("git", ["commit", "-m", "test"])).toBe(false);
  });

  it("lets a command through that only mentions a test run", () => {
    for (const cmd of [
      'git commit -m "fix: it\n\nnpx vitest run: 12 passed"',
      "git commit -F - <<'EOF'\nfeat: x\n\npnpm test passed\nEOF",
      "echo 'pnpm test; npx vitest run'",
      'rg -n "a|vitest run" src',
    ])
      expect(ruleVerdict(cmd, busy), cmd).toBe("");
  });

  it("still sees a test run behind a shell, a pipe or after a heredoc", () => {
    for (const cmd of [
      "bash -c 'pnpm test'",
      'powershell -Command "npx vitest run"',
      "cd x && npx vitest run a.test.ts | tail -5",
      "cat > a.txt <<'EOF'\nhello\nEOF\nnpx vitest run",
      'CI=1 pnpm -s test "a b"',
    ])
      expect(ruleVerdict(cmd, busy), cmd).toContain("second test run");
  });

  it("counts a process as vitest by the program it runs, not by a mention", () => {
    for (const line of [
      "node /r/node_modules/.bin/vitest run",
      "node /r/node_modules/vitest/vitest.mjs run a.test.ts",
      "node --max-old-space-size=4096 /r/node_modules/vitest/dist/workers/forks.js",
      "node (vitest 1)",
      '"C:\\Program Files\\nodejs\\node.exe" "C:\\r\\node_modules\\vitest\\vitest.mjs" run',
      "/usr/bin/node /r/node_modules/.pnpm/vitest@2.1.9/node_modules/vitest/vitest.mjs run",
    ])
      expect(isVitest(line), line).toBe(true);
    for (const line of [
      "/bin/bash -c source x && npx vitest run a.test.ts | tail",
      "claude -p --allowedTools Bash(npx vitest:*) vitest run",
      "node /usr/lib/node_modules/claude/cli.js -p vitest run",
      "rg vitest.mjs",
    ])
      expect(isVitest(line), line).toBe(false);
  });

  it("refuses a test run only while another vitest is running", () => {
    expect(ruleVerdict("pnpm test", busy)).toContain("second test run");
    expect(ruleVerdict("pnpm exec vitest run kit", busy)).toContain(
      "second test run",
    );
    expect(ruleVerdict("pnpm test", idle)).toBe("");
    expect(ruleVerdict("pnpm lint", busy)).toBe("");
  });
});
