// The CD template /setup writes (refit plan section 3 "CD", work package 3.5).
// Described in cd-template.md beside this file.
//
//   node cd-template.mjs [repo dir] [--dry-run]
//
// Only written when the repo deploys. Writes `.github/workflows/cd.yml`, or the draft
// `.github/cd.kit.yml`, which GitHub doesn't run, when a workflow of the repo's deploys
// already. Never overwrites either: a kit file that already exists is left alone.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { detectEol, withEol } from "./eol.mjs";

// Same pins as the CI template (and this repo's own ci.yml).
const CHECKOUT = "actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0";
const PNPM = "pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4.3.0";
const NODE = "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0";

// Files that say "this repo deploys somewhere".
const DEPLOY_FILES = [
  "Dockerfile",
  "fly.toml",
  "vercel.json",
  "netlify.toml",
  "wrangler.toml",
  "wrangler.json",
  "serverless.yml",
  "render.yaml",
  "app.yaml",
  "Procfile",
  "railway.json",
];
const DEPLOY_SCRIPTS = ["deploy", "deploy:staging", "deploy:production"];
/** What makes an app people install, which has no server to deploy to. */
const INSTALLED = [
  ["Tauri", ["src-tauri/tauri.conf.json", "src-tauri/Tauri.toml"], ["@tauri-apps/cli"]],
  ["Electron", ["electron-builder.yml", "electron-builder.json", "forge.config.js"], ["electron-builder", "@electron-forge/cli"]],
];
const MIGRATE_SCRIPTS = ["migrate", "db:migrate", "migrate:deploy"];
const MIGRATE_DIRS = ["migrations", "prisma/migrations", "drizzle", "alembic"];

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
};

/** Whether the repo deploys, what with, and whether it has migrations. */
export function detectDeploy(dir) {
  const has = (f) => existsSync(join(dir, f));
  const manifest = has("package.json") ? (readJson(join(dir, "package.json")) ?? {}) : undefined;
  const scripts = manifest?.scripts ?? {};
  const files = DEPLOY_FILES.filter(has);
  const deployScripts = DEPLOY_SCRIPTS.filter((s) => s in scripts);
  const migrateScript = MIGRATE_SCRIPTS.find((s) => s in scripts);
  const migrateDir = MIGRATE_DIRS.find(has);
  const manager = !manifest
    ? undefined
    : has("pnpm-lock.yaml") || has("pnpm-workspace.yaml")
      ? "pnpm"
      : has("yarn.lock")
        ? "yarn"
        : "npm";
  const packages = { ...manifest?.dependencies, ...manifest?.devDependencies };
  return {
    installed: INSTALLED.find(([, marks, names]) => marks.some(has) || names.some((n) => n in packages))?.[0],
    unlocked: !["pnpm-lock.yaml", "yarn.lock", "package-lock.json", "npm-shrinkwrap.json"].some(has),
    deploys: files.length > 0 || deployScripts.length > 0,
    signals: [...files, ...deployScripts.map((s) => `script ${s}`)],
    node: Boolean(manifest),
    manager,
    nvmrc: has(".nvmrc"),
    // Per-environment script if the repo has one, else plain `deploy`, else a placeholder.
    deployScripts,
    migrateScript,
    migrations: Boolean(migrateScript || migrateDir),
  };
}

/** What a workflow does, without its comments. */
const stepsIn = (text) => text.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
/** Whether a workflow deploys: one that only says so in a comment doesn't. */
export const deploysIn = (text) => /\bdeploy/i.test(stepsIn(text));
/** Whether one still has a step of the template's to fill in. */
export const unfilledIn = (text) => deploysIn(text) && /\bTODO\b|^ +DATABASE_URL: ""$/m.test(stepsIn(text));

const run_ = (manager, script) => (manager === "npm" ? `npm run ${script}` : `${manager} run ${script}`);

const TODO = 'echo "TODO -';

function deployCommand(d, env) {
  if (d.node) {
    const own = `deploy:${env}`;
    if (d.deployScripts.includes(own)) return run_(d.manager, own);
    if (d.deployScripts.includes("deploy")) return run_(d.manager, "deploy");
  }
  return `${TODO} deploy to ${env} (the repo's deploy command goes here)" && exit 1`;
}

function migrateCommand(d) {
  if (d.node && d.migrateScript) return run_(d.manager, d.migrateScript);
  return `echo "TODO - run the repo's migrations against this environment" && exit 1`;
}

const indent = (n, text) =>
  text
    .split("\n")
    .map((l) => (l ? " ".repeat(n) + l : l))
    .join("\n");

function nodeSetup(d) {
  // `npm ci` and setup-node's cache both fail without a lockfile.
  const install = { pnpm: "pnpm install --frozen-lockfile", yarn: "yarn install --frozen-lockfile", npm: d.unlocked ? "npm install" : "npm ci" };
  return [
    ...(d.manager === "pnpm" ? [`- name: Set up pnpm\n  uses: ${PNPM}`] : []),
    `- name: Set up Node\n  uses: ${NODE}\n  with:\n    ${d.nvmrc ? "node-version-file: .nvmrc" : "node-version: 22"}${d.unlocked ? "" : `\n    cache: ${d.manager}`}`,
    `- name: Install\n  timeout-minutes: 8\n  run: ${install[d.manager]}`,
  ];
}

function job(d, env) {
  const prod = env === "production";
  const deploy = deployCommand(d, env);
  const todo = deploy.startsWith(TODO);
  const steps = [
    // All of the history for a tag, so that the next step needs no fetch: a private repo would
    // ask it for a password, which checkout doesn't leave behind.
    `- name: Checkout\n  uses: ${CHECKOUT}\n  with:\n${prod ? "    fetch-depth: 0\n" : ""}    persist-credentials: false`,
    ...(prod
      ? [
          // A tag can sit on any branch; production only takes one that is on main.
          `- name: Tag must be on main\n  run: |\n    git merge-base --is-ancestor HEAD origin/main || { echo "::error::$GITHUB_REF_NAME is not on main"; exit 1; }`,
        ]
      : []),
    // Before the migration: a database that moved on under the old code is the worst of both.
    ...(todo ? [`- name: Deploy ${env} (fill in, then move below the migration)\n  env:\n    DEPLOY_ENV: ${env}\n  run: ${deploy}`] : []),
    ...(d.node ? nodeSetup(d) : []),
    ...(d.migrations
      ? [
          // Without its address most tools make a new, empty database here, and pass.
          `- name: Migrate ${env}${prod ? " (after the approval, where there is one)" : ""}\n  env:\n    # The ${env} environment's secret, under the name the migration reads.\n    DATABASE_URL: ""\n  run: |\n    test -n "$DATABASE_URL" || { echo "::error::Map the ${env} database's secret under env here"; exit 1; }\n    ${migrateCommand(d)}`,
        ]
      : []),
    ...(todo ? [] : [`- name: Deploy ${env}\n  env:\n    DEPLOY_ENV: ${env}\n  run: ${deploy}`]),
  ];
  // The job's `environment:` is what holds the secrets and, for production, the approval.
  return `  deploy-${env}:
    name: deploy-${env}
    if: ${prod ? "startsWith(github.ref, 'refs/tags/v')" : "github.ref == 'refs/heads/staging'"}
    runs-on: ubuntu-latest
    timeout-minutes: 20
    # Secrets and, for production, required reviewers live on this GitHub environment.
    environment: ${env}
    steps:
${steps.map((s) => indent(6, s)).join("\n")}
`;
}

/** The workflow text for a detected repo. */
export function renderWorkflow(d) {
  return `# Kit CD template. Deploys on a push to staging (staging environment) and on a v* tag
# on main (production environment).
#
# - Migrations run only here, never from an agent session${d.migrations ? "" : " (this repo showed none; the step is left out)"}.
# - Approval: add required reviewers to the \`production\` environment (Settings > Environments),
#   and its job waits for them, the migration included. GitHub has reviewers for public
#   repos, and for private ones only on Enterprise. Without them nothing waits: pushing the tag
#   is the approval, so only the owner pushes one.
# - Deploy and database credentials are secrets of the \`staging\` and \`production\`
#   environments, which a private repo has from the Pro plan on. They are never in \`.env\` or in
#   an agent session.
# - Fill in the TODO lines, and map each secret under \`env:\` of the step that needs it.
name: CD

on:
  push:
    branches: [staging]
    tags: ["v*"]

permissions:
  contents: read

# Deploys queue behind each other and are never cancelled half way.
concurrency:
  group: \${{ github.workflow }}-\${{ github.ref_type == 'tag' && 'production' || 'staging' }}
  cancel-in-progress: false

jobs:
${job(d, "staging")}
${job(d, "production")}`;
}

function hasBranch(dir, name) {
  try {
    return execFileSync("git", ["branch", "--all", "--list", name, `origin/${name}`], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
  } catch {
    return false;
  }
}

export function run(dir, { dryRun = false } = {}) {
  const d = detectDeploy(dir);
  const out = [];
  if (!d.deploys && d.installed) {
    out.push(
      `This is an app people install (${d.installed}), with no server to deploy to: no CD template written. What it needs instead is a workflow that builds its installers, a signature on them, and a way to update: see the desktop-release skill.`,
    );
    return { status: "ok", written: false, lines: out, deploy: d };
  }
  if (!d.deploys) {
    out.push(
      "This repo does not deploy (no deploy script, Dockerfile, fly/vercel/netlify/wrangler config...): no CD template written.",
    );
    return { status: "ok", written: false, lines: out, deploy: d };
  }
  const workflows = join(dir, ".github", "workflows");
  const existing = existsSync(workflows) ? readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f)) : [];
  // A second workflow that deploys would deploy everything twice, so beside one it is a draft GitHub doesn't run.
  const deploying = existing.filter((f) => f !== "cd.yml" && deploysIn(readFileSync(join(workflows, f), "utf8")));
  const name = deploying.length ? ".github/cd.kit.yml" : ".github/workflows/cd.yml";
  const target = join(dir, name);
  if (existsSync(target)) {
    out.push(`${name} already exists, left as it is.`);
    return { status: "ok", written: false, lines: out, deploy: d };
  }
  if (!dryRun) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, withEol(renderWorkflow(d), detectEol(dir)));
  }
  out.push(
    `${name} ${dryRun ? "would be written" : "written"} (deploy signals: ${d.signals.join(", ")})${deploying.length ? `, a draft GitHub doesn't run: ${deploying.join(", ")} deploys already, so copy what it lacks, then delete the draft` : ""}`,
    "Checklist: create the `staging` and `production` environments, and put deploy and database secrets on the environments only. Add required reviewers to production where GitHub has them: public repos, and private ones on Enterprise. Without them, pushing a v* tag is the approval.",
    ...(hasBranch(dir, "staging") ? [] : ["There is no `staging` branch here, so the staging job won't run until there is one."]),
  );
  if (!d.migrations) out.push("No migrations found: the migrate step was left out.");
  return { status: "ok", written: !dryRun, lines: out, deploy: d };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--")) ?? ".";
  for (const line of run(resolve(dir), { dryRun: args.includes("--dry-run") }).lines) console.log(line);
}
