// The CI template /setup writes (refit plan section 3 "CI (cheap by default)",
// work package 3.4), and the monthly-minutes estimate it prints. Described in
// ci-template.md beside this file.
//
//   node ci-template.mjs [repo dir] [--dry-run] [--minutes <n>] [--prs-per-day <n>]
//
// Writes `.github/workflows/ci.kit.yml` when the repo already has a workflow,
// `.github/workflows/ci.yml` when it has none. Never overwrites either: a
// kit file that already exists is left as it is.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { detectEol, withEol } from "./eol.mjs";
import { missingIn, partSteps, withOwnChecks } from "./ci-parts.mjs";
import { findStacks } from "./stacks.mjs";

// Same pins as this repo's own ci.yml.
const CHECKOUT = "actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0";
const PNPM = "pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4.3.0";
const NODE = "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0";
const CACHE = "actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830 # v4.3.0";
const GITLEAKS = "gitleaks/gitleaks-action@ff98106e4c7b2bc287b24eaf42907196329070c7 # v2.3.9";
// Tag-pinned: no SHA recorded for these yet (see ci-template.md).
const PYTHON = "actions/setup-python@v5";
const GO = "actions/setup-go@v5";

// Dollars per minute and the Free-plan allowance: docs/refit-plan.md section 2.
export const LINUX_RATE = 0.006;
export const ALLOWANCE_USD = 12;
export const DEFAULT_MINUTES_PER_RUN = 4;
export const DEFAULT_PRS_PER_DAY = 2;
export const DAYS_PER_MONTH = 30;
// Per PR: the ready run, this many fix-up runs, and one run on develop after the merge.
export const FIXUP_RUNS_PER_PR = 1;

// The code scan. pipx is on ubuntu-latest; the version is pinned so a run repeats.
const SEMGREP = "1.190.0";
const RULES = ".github/semgrep.yml";

const GATE = "if: steps.scope.outputs.docs != 'true'";

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
};

/** The kind of the stack in the repo's root, and every other part as `parts`. */
export function detectStack(dir) {
  const root = detectRoot(dir);
  const stacks = findStacks(dir);
  // The template has steps of its own for these four; any other stack is checked as a part.
  const own = { node: "Node", python: "Python", go: "Go", rust: "Rust" }[root.kind];
  const found = stacks.filter((s) => s.path !== "" || s.stack !== own).map((s) => withFiles(dir, s));
  const also = readJson(join(dir, "operatari.json"))?.commands?.also;
  const parts = withOwnChecks(found, Array.isArray(also) ? also : []);
  return root.kind === "unknown" && parts.length ? { kind: "parts", parts } : { ...root, parts };
}

const withFiles = (dir, part) => ({
  ...part,
  files: readdirSync(join(dir, part.path)),
  scripts: part.stack === "Node" ? Object.keys(readJson(join(dir, part.path, "package.json"))?.scripts ?? {}) : [],
  manifestText: readFileSync(join(dir, part.manifest), "utf8"),
});

/** The root's stack, from its manifest files. First match wins. */
function detectRoot(dir) {
  const has = (f) => existsSync(join(dir, f));
  if (has("package.json")) {
    const scripts = (readJson(join(dir, "package.json")) ?? {}).scripts ?? {};
    const manager =
      has("pnpm-lock.yaml") || has("pnpm-workspace.yaml") ? "pnpm" : has("yarn.lock") ? "yarn" : "npm";
    return {
      kind: "node",
      manager,
      workspace: has("pnpm-workspace.yaml"),
      // `npm ci` and setup-node's cache both fail without a lockfile.
      unlocked: !["pnpm-lock.yaml", "yarn.lock", "package-lock.json", "npm-shrinkwrap.json"].some(has),
      // Only scripts the repo has: never invent one.
      scripts: ["lint", "typecheck", "test", "format", "boundaries", "deadcode", "knip"].filter((s) => s in scripts),
      // The build command runs after the checks; it is not in `scripts` so that list stays the checks.
      build: "build" in scripts,
      e2e: ["test:e2e", "e2e"].find((s) => s in scripts),
      playwright: /"(?:@playwright\/test|playwright)":/.test(readFileSync(join(dir, "package.json"), "utf8")),
      nvmrc: has(".nvmrc"),
      yarnClassic: manager === "yarn" && !/^yarn@([2-9]|\d\d)/.test(readJson(join(dir, "package.json"))?.packageManager ?? ""),
    };
  }
  if (has("pyproject.toml") || has("requirements.txt") || has("setup.py")) {
    return { kind: "python", pyproject: has("pyproject.toml") };
  }
  if (has("go.mod")) return { kind: "go" };
  if (has("Cargo.toml")) return { kind: "rust" };
  return { kind: "unknown" };
}

// A step is { text, gated }: text is the YAML of one list item without its
// leading "- ", gated steps skip on a docs-only PR.
const step = (text, gated = true) => ({ text, gated });

/** Fails on a high or critical hole in a package that ships; ones only developers use don't count. */
function nodeAudit(s) {
  if (s.manager === "pnpm") return "pnpm audit --prod --audit-level high";
  if (s.manager === "npm") return "npm audit --omit=dev --audit-level=high";
  // Yarn 1 answers with a sum: 8 is high, 16 is critical.
  return s.yarnClassic
    ? "yarn audit --groups dependencies --level high || [ $? -lt 8 ]"
    : "yarn npm audit --environment production --severity high --recursive";
}

function stackSteps(s) {
  if (s.kind === "node") {
    const run = (script) => (s.manager === "npm" ? `npm run ${script}` : `${s.manager} run ${script}`);
    const install = s.unlocked
      ? { pnpm: "pnpm install --no-frozen-lockfile", npm: "npm install" }
      : { pnpm: "pnpm install --frozen-lockfile", yarn: "yarn install --frozen-lockfile", npm: "npm ci" };
    // A PR tests only the packages it touches, where pnpm can tell; a push tests all.
    const test =
      s.manager === "pnpm" && s.workspace
        ? `run: |
    if [ "$GITHUB_EVENT_NAME" = pull_request ]; then
      pnpm -r --filter "...[origin/$GITHUB_BASE_REF]" --if-present run test
    else
      pnpm -r --if-present run test
    fi`
        : `run: ${run("test")}`;
    return {
      setup: [
        ...(s.manager === "pnpm" ? [step(`name: Set up pnpm\n  uses: ${PNPM}`)] : []),
        step(
          `name: Set up Node\n  uses: ${NODE}\n  with:\n    ${s.nvmrc ? "node-version-file: .nvmrc" : "node-version: 22"}${s.unlocked ? "" : `\n    cache: ${s.manager}`}`,
        ),
        step(`name: Install\n  timeout-minutes: 8\n  run: ${install[s.manager]}`),
      ],
      audit: nodeAudit(s),
      checks: [
        ...s.scripts.map((name) => step(`name: ${name}
  ${name === "test" ? test : `run: ${run(name)}`}`)),
        ...(s.build ? [step(`name: build
  run: ${run("build")}`)] : []),
      ],
    };
  }
  if (s.kind === "python") {
    return {
      setup: [
        step(`name: Set up Python\n  uses: ${PYTHON}\n  with:\n    python-version: "3.12"\n    cache: pip`),
        step(
          `name: Install\n  timeout-minutes: 8\n  run: |\n    python -m pip install --upgrade pip ruff pytest\n    if [ -f requirements.txt ]; then pip install -r requirements.txt; fi\n    ${s.pyproject ? "pip install -e '.[dev]' || pip install -e ." : "true"}`,
        ),
      ],
      audit: "pipx run pip-audit --path \"$(python -c 'import site; print(site.getsitepackages()[0])')\"",
      checks: [step("name: lint\n  run: ruff check ."), step("name: test\n  run: pytest -q")],
    };
  }
  if (s.kind === "go") {
    return {
      setup: [step(`name: Set up Go\n  uses: ${GO}\n  with:\n    go-version-file: go.mod`)],
      audit: "go run golang.org/x/vuln/cmd/govulncheck@latest ./...",
      checks: [step("name: vet\n  run: go vet ./..."), step("name: test\n  run: go test ./...")],
    };
  }
  return {
    // rust: the toolchain is on ubuntu-latest already; cache what cargo fetches and builds.
    setup: [
      step(
        `name: Cache cargo\n  uses: ${CACHE}\n  with:\n    path: |\n      ~/.cargo/registry\n      ~/.cargo/git\n      target\n    key: cargo-\${{ hashFiles('**/Cargo.lock') }}\n    restore-keys: cargo-`,
      ),
    ],
    audit: "cargo audit --version || cargo install cargo-audit --locked\n    cargo audit",
    checks: [
      step("name: lint\n  run: cargo clippy --all-targets -- -D warnings"),
      step("name: test\n  run: cargo test"),
    ],
  };
}

const indent = (n, text) =>
  text
    .split("\n")
    .map((l) => (l ? " ".repeat(n) + l : l))
    .join("\n");

/** One list item: "- " then the text, a gate line after the name line when gated. */
const item = (n, { text, gated, part }) => {
  const [first, ...rest] = text.split("\n");
  const gate = part ? `${GATE} && contains(steps.scope.outputs.parts, '(${part})')` : GATE;
  return indent(n, [`- ${first}`, ...(gated ? [`  ${gate}`] : []), ...rest].join("\n"));
};

/** The lines that say which parts a PR changes, so the others cost nothing; a push checks all. */
function scopeOf(parts) {
  const folders = [...new Set(parts.map((p) => p.path).filter(Boolean))];
  if (folders.length === 0) return "";
  return `
    parts=
    for part in ${folders.join(" ")}; do
      if [ "$GITHUB_EVENT_NAME" != pull_request ] || echo "$other" | grep -Eq "^$part/|\\.(sql|proto|graphqls?|gql|fbs|avsc)$"; then parts="$parts($part)"; fi
    done
    echo "parts=$parts" | tee -a "$GITHUB_OUTPUT"`;
}

const labelOf = ({ kind, manager, parts = [] }) =>
  [...(kind === "parts" ? [] : [kind, manager]), ...parts.map((p) => (p.path ? `${p.stack} in ${p.path}` : p.stack))].filter(Boolean).join(", ");

/** The workflow text for a detected stack. */
export function renderWorkflow(stack) {
  const { setup, audit, checks } = stack.kind === "parts" ? { setup: [], checks: [] } : stackSteps(stack);
  const parts = stack.parts ?? [];
  const steps = [
    step(`name: Checkout\n  uses: ${CHECKOUT}\n  with:\n    fetch-depth: 0\n    persist-credentials: false`, false),
    step(
      `name: Secret scan\n  uses: ${GITLEAKS}\n  env:\n    GITHUB_TOKEN: \${{ github.token }}\n    # Organisation-owned repos need a gitleaks licence key in this secret.\n    GITLEAKS_LICENSE: \${{ secrets.GITLEAKS_LICENSE }}`,
      false,
    ),
    // Docs-only PRs stop after the secret scan, as the plan's table says.
    step(
      `name: Scope\n  id: scope\n  run: |\n    docs=false\n    if [ "$GITHUB_EVENT_NAME" = pull_request ]; then\n      other=$(git diff --name-only "origin/$GITHUB_BASE_REF...HEAD" | grep -Ev '^(docs/|\\.changeset/)|\\.md$' || true)\n      [ -z "$other" ] && docs=true\n    fi\n    echo "docs=$docs" | tee -a "$GITHUB_OUTPUT"${scopeOf(parts)}`,
      false,
    ),
    step(`name: Code scan\n  run: pipx run semgrep==${SEMGREP} scan --error --metrics=off --config ${RULES}`),
    ...setup,
    ...(audit ? [step(`name: Package scan\n  run: |\n    ${audit}`)] : []),
    ...checks,
    // After the root's build: a desktop app's other half may need what it made.
    ...partSteps(parts, { root: stack.kind, cache: CACHE }),
  ];
  const e2e =
    stack.kind === "node" && stack.e2e
      ? `
  # On the \`e2e\` label, a develop push or a staging push. Not a required check.
  e2e:
    name: e2e
    if: >-
      (github.event_name == 'push' && github.ref_name != 'main')
      || contains(github.event.pull_request.labels.*.name, 'e2e')
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
${[
  step(`name: Checkout\n  uses: ${CHECKOUT}\n  with:\n    persist-credentials: false`, false),
  ...stackSteps(stack).setup.map((s) => ({ ...s, gated: false })),
  ...(stack.playwright ? [step("name: Browser\n  run: npx playwright install --with-deps chromium", false)] : []),
  step(`name: e2e\n  run: ${stack.manager === "npm" ? "npm run" : `${stack.manager} run`} ${stack.e2e === true ? "test:e2e" : stack.e2e}`, false),
]
  .map((s) => item(6, s))
  .join("\n")}
`
      : "";
  return `# Cheap by default (kit template: ${labelOf(stack)}). \`ci\` is the only required check.
#
# - A push to a draft PR runs nothing.
# - A ready PR runs one Ubuntu job: secret scan, code scan and package scan, then lint, typecheck, tests
#   and the build (when the repo has one).
#   A docs-only PR stops after the secret scan.
# - A push to develop, staging or main runs the same job (docs-only pushes run nothing).
# - Add Windows or macOS legs and a nightly only when the repo ships on them,
#   and run them on staging, not on every PR.
name: CI

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, converted_to_draft, labeled]
  push:
    branches: [main, staging, develop]
    paths-ignore:
      - "docs/**"
      - ".changeset/**"
      - "*.md"

# pull-requests: read is for the secret scan: gitleaks-action lists a PR's commits through
# the API and fails with 403 on private repos without it.
permissions:
  contents: read
  pull-requests: read

# Superseded PR runs are cancelled. Push runs are grouped by commit, so a merge
# never cancels the one before it.
concurrency:
  group: \${{ github.workflow }}-\${{ github.event_name == 'pull_request' && github.ref || github.sha }}
  cancel-in-progress: \${{ github.event_name == 'pull_request' }}

jobs:
  ci:
    name: ci
    # converted_to_draft only cancels the run in progress.
    if: github.event_name != 'pull_request' || (github.event.pull_request.draft == false && github.event.action != 'converted_to_draft')
    runs-on: ubuntu-latest
    timeout-minutes: ${10 + 15 * parts.length}
    steps:
${steps.map((s) => item(6, s)).join("\n")}
${e2e}`;
}

/** Expected monthly Linux minutes and dollars for the generated job. */
export function estimateMinutes({
  minutesPerRun = DEFAULT_MINUTES_PER_RUN,
  prsPerDay = DEFAULT_PRS_PER_DAY,
} = {}) {
  const runsPerPr = 1 + FIXUP_RUNS_PER_PR + 1;
  const minutes = Math.ceil(prsPerDay * DAYS_PER_MONTH * runsPerPr * minutesPerRun);
  const allowanceMinutes = Math.round(ALLOWANCE_USD / LINUX_RATE);
  return {
    minutes,
    dollars: minutes * LINUX_RATE,
    allowanceMinutes,
    percent: (100 * minutes) / allowanceMinutes,
    runsPerPr,
  };
}

/** The code scan's rules, beside the workflow; a file that is there is left as it is. */
function writeRules(dir, dryRun) {
  const target = join(dir, RULES);
  if (existsSync(target)) return `${RULES} already exists, left as it is.`;
  if (!dryRun) {
    const text = readFileSync(new URL("templates/semgrep.yml", import.meta.url), "utf8");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, withEol(text.replace(/\r\n/g, "\n"), detectEol(dir)));
  }
  return `${RULES} ${dryRun ? "would be written" : "written"} (the code scan's rules)`;
}

/** A workflow a pull request starts: what runs only after a merge stops nothing. */
const runsOnPrs = (text) => /\bpull_request\b|^on:[ \t]*(?:push|\[[^\]]*\bpush\b)/m.test(text);

/** The template's checks that none of the workflows a PR starts run. A script counts when its name or its command is there. */
function missingSteps(stack, text) {
  const scans = { gitleaks: /gitleaks/, semgrep: /semgrep/, "package scan": /\baudit\b|osv-scanner|govulncheck|dependency-review/ };
  const own = Object.entries(scans).filter(([, re]) => !re.test(text)).map(([name]) => name);
  const scripts = [...(stack.scripts ?? []), ...(stack.build ? ["build"] : [])];
  const parts = (stack.parts ?? []).flatMap((p) => missingIn(p, text));
  return [...own, ...parts, ...scripts.filter((s) => !new RegExp(`\\b(?:npm|pnpm|yarn|bun)\\b[^\\n]*\\b${s}\\b`).test(text))];
}

export function run(dir, { dryRun = false, minutesPerRun, prsPerDay } = {}) {
  const stack = detectStack(dir);
  const out = [];
  const workflows = join(dir, ".github", "workflows");
  const existing = existsSync(workflows) ? readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f)) : [];
  const name = existing.length ? "ci.kit.yml" : "ci.yml";
  const target = join(workflows, name);
  const lacks = existing.length ? missingSteps(stack, existing.map((f) => readFileSync(join(workflows, f), "utf8")).filter(runsOnPrs).join("\n")) : [];
  if (stack.kind === "unknown") {
    out.push("No known stack yet: no CI template written. Run /setup again once the repo has code.");
  } else if (existing.includes(name)) {
    out.push(`.github/workflows/${name} already exists, left as it is.`);
  } else if (existing.length && lacks.length === 0) {
    out.push(`The repo's own CI (${existing.join(", ")}) already has every step of the template: nothing written.`);
  } else {
    if (!dryRun) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, withEol(renderWorkflow(stack), detectEol(dir)));
    }
    const label = labelOf(stack);
    out.push(
      `.github/workflows/${name} ${dryRun ? "would be written" : "written"} (${label})${existing.length ? `; beside ${existing.join(", ")}, not over it. The repo's own CI has no ${lacks.join(", ")}: add those, then delete the .kit file` : ""}`,
    );
  }
  if (stack.kind === "unknown") return { status: "problems", lines: out, stack };
  out.push(writeRules(dir, dryRun));
  // These are the template's minutes: they say nothing about a workflow the repo already had.
  if (existing.length) return { status: "ok", lines: out, stack };
  const perRun = minutesPerRun ?? DEFAULT_MINUTES_PER_RUN * (stack.parts.length + (stack.kind === "parts" ? 0 : 1));
  const e = estimateMinutes({ minutesPerRun: perRun, prsPerDay });
  out.push(
    `Expected Actions use at ${prsPerDay ?? DEFAULT_PRS_PER_DAY} PRs a day: about ${e.minutes} Linux minutes a month${stack.parts.length ? ", if every PR changes every part" : ""} (${e.runsPerPr} runs a PR at ${perRun} billed minutes each), $${e.dollars.toFixed(2)}.`,
    `Allowance on a Free plan: $${ALLOWANCE_USD} a month, about ${e.allowanceMinutes} Linux minutes; that is ${e.percent.toFixed(0)}% of it (target: 60% or less). Public repos and self-hosted runners are free.`,
  );
  return { status: "ok", lines: out, stack };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const args = process.argv.slice(2);
  const valued = ["--minutes", "--prs-per-day"];
  const num = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? Number(args[i + 1]) : undefined;
  };
  const dir = args.find((a, i) => !a.startsWith("--") && !valued.includes(args[i - 1])) ?? ".";
  const result = run(resolve(dir), {
    dryRun: args.includes("--dry-run"),
    minutesPerRun: num("--minutes"),
    prsPerDay: num("--prs-per-day"),
  });
  for (const line of result.lines) console.log(line);
  process.exitCode = result.status === "ok" ? 0 : 1;
}
