// The CI steps for the parts of a repo the template has no steps of its own for: a second
// language, or a root in one of the languages stacks.mjs knows. Each part is set up, its
// packages scanned where there is a scanner, and checked with the same commands a card is.

import { checkName } from "./check-commands.mjs";

// Tag-pinned, as no SHA is recorded for these (see ci-template.md). A tool with no action
// here is on ubuntu-latest already.
const ACTIONS = {
  Python: ["actions/setup-python@v5", 'python-version: "3.12"'],
  Go: ["actions/setup-go@v5", (dir) => `go-version-file: ${dir}go.mod`],
  Node: ["actions/setup-node@v4", "node-version: 22"],
  Ruby: ["ruby/setup-ruby@v1", 'ruby-version: "3.3"'],
  "Java or Kotlin": ["actions/setup-java@v4", "distribution: temurin\n    java-version: 21"],
  Elixir: ["erlef/setup-beam@v1", 'otp-version: "27"\n    elixir-version: "1.17"'],
  Dart: ["subosito/flutter-action@v2", "channel: stable"],
  Deno: ["denoland/setup-deno@v2", "deno-version: v2.x"],
};
/** The scanner's own program, pinned and checked: building it takes minutes of every run. */
export const CARGO_AUDIT = [
  'name="cargo-audit-x86_64-unknown-linux-gnu-v0.23.0"',
  'curl -sSfL --retry 3 -o "$RUNNER_TEMP/audit.tgz" "https://github.com/rustsec/rustsec/releases/download/cargo-audit%2Fv0.23.0/$name.tgz"',
  'echo "b77993532b253fcbf550996d7716465ec3d734d4e74e7f87bfb65a19add0fb59  $RUNNER_TEMP/audit.tgz" | sha256sum --check',
  'tar -xzf "$RUNNER_TEMP/audit.tgz" -C ~/.cargo/bin --strip-components=1 "$name/cargo-audit"',
  "cargo audit",
].join("\n");
const AUDITS = {
  Rust: CARGO_AUDIT,
  Go: "go run golang.org/x/vuln/cmd/govulncheck@latest ./...",
  PHP: "composer audit",
  Python: "python -m pip install pip-audit\npip-audit",
};
/** What a Tauri app's Rust half links to, for lint and tests: the web view, which brings GTK, and D-Bus. */
const TAURI = "sudo apt-get update\nsudo apt-get install -y --no-install-recommends libwebkit2gtk-4.1-dev libdbus-1-dev";

const NODE_INSTALLS = [
  ["pnpm-lock.yaml", "pnpm", "corepack enable && pnpm install --frozen-lockfile"],
  ["yarn.lock", "yarn", "corepack enable && yarn install --frozen-lockfile"],
  ["package-lock.json", "npm", "npm ci"],
];

const PYTHON_TOOLS = ["ruff", "flake8", "mypy", "pyright", "pytest"];

function pythonInstall(files, commands) {
  if (files.includes("uv.lock")) return "pipx install uv && uv sync";
  if (files.includes("poetry.lock")) return "pipx install poetry && poetry install";
  const reqs = files.filter((f) => /^requirements[\w-]*\.txt$/.test(f)).map((f) => `-r ${f}`);
  const used = Object.values(commands).flat();
  const wanted = [...PYTHON_TOOLS.filter((t) => used.includes(t)), ...(files.includes("pyproject.toml") ? ["-e ."] : []), ...reqs];
  return wanted.length ? `python -m pip install ${wanted.join(" ")}` : undefined;
}

function nodePart({ files, scripts }) {
  const [, manager, install] = NODE_INSTALLS.find(([lock]) => files.includes(lock)) ?? ["", "npm", "npm install"];
  const checks = ["lint", "typecheck", "test", "build"].filter((s) => scripts.includes(s));
  return { install, checks: checks.map((name) => [name, `${manager} run ${name}`]) };
}

const quoted = (word) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

/**
 * The parts with what `commands.also` in operatari.json says: another command for a check, none
 * for one that is off, and a part of its own for a check in a language nothing here knows.
 */
export function withOwnChecks(parts, also) {
  const left = new Map(also.map((a) => [a.name, a]));
  const known = parts.map((part) => {
    const commands = { ...part.commands };
    for (const id of ["install", "lint", "typecheck", "tests"]) {
      const name = checkName(id, part);
      if (left.has(name)) commands[id] = left.get(name).run;
      left.delete(name);
    }
    return { ...part, commands };
  });
  const others = [...left.values()].filter((a) => a.run?.length);
  return [...known, ...others.map((a) => ({ stack: a.name, path: a.dir === "." ? "" : a.dir, own: true, commands: { [a.name]: a.run } }))];
}

/** A part's install line and its checks as `[name, command]`. */
function workOf(part) {
  if (part.stack === "Node") return nodePart(part);
  const { install, ...commands } = part.commands;
  const checks = Object.entries(commands).filter(([, argv]) => argv?.length).map(([id, argv]) => [id, argv.map(quoted).join(" ")]);
  const how = { Python: () => pythonInstall(part.files, commands), Ruby: () => "bundle install" }[part.stack];
  return { install: how ? how() : install?.join(" "), checks };
}

/** Keyed by the Rust version too: what another version built can't be used again. */
export const cargoCache = (cache, path) =>
  `name: Cache cargo\n  uses: ${cache}\n  with:\n    path: |\n      ~/.cargo/registry\n      ~/.cargo/git\n      ${path ? `${path}/` : ""}target\n    key: cargo-\${{ steps.scope.outputs.rustc }}-\${{ hashFiles('**/Cargo.lock') }}\n    restore-keys: cargo-\${{ steps.scope.outputs.rustc }}-`;

/**
 * The steps for every part, as `{ text, gated, part }`: `part` is the folder whose change
 * runs it, and none for the root. `root` is the kind already set up, `cache` the cache action.
 */
export function partSteps(parts, { root, cache }) {
  const ready = new Set([{ node: "Node", python: "Python", go: "Go" }[root]]);
  return parts.flatMap((part) => {
    const { stack, path, manifestText } = part;
    const where = part.own ? path || "root" : path ? `${stack}, ${path}` : stack;
    const { install, checks } = workOf(part);
    const inPart = (name, run) =>
      `name: ${JSON.stringify(`${name} (${where})`)}\n${path ? `  working-directory: ${path}\n` : ""}  run: |\n${run.split("\n").map((l) => `    ${l}`).join("\n")}`;
    const [uses, options] = ACTIONS[stack] ?? [];
    const setUp = uses && !ready.has(stack);
    ready.add(stack);
    const withText = typeof options === "function" ? options(path ? `${path}/` : "") : options;
    const texts = [
      ...(stack === "Rust" ? [cargoCache(cache, path)] : []),
      ...(setUp ? [`name: Set up ${stack}\n  uses: ${uses}\n  with:\n    ${withText}`] : []),
      ...(stack === "Rust" && /\btauri\b/.test(manifestText) ? [inPart("Linux libraries", TAURI)] : []),
      ...(install ? [inPart("packages", install)] : []),
      ...(AUDITS[stack] ? [inPart("package scan", AUDITS[stack])] : []),
      ...checks.map(([name, run]) => inPart(name, run)),
    ];
    // A tool is set up for every part that needs it, so that step can't wait on one folder.
    return texts.map((text) => ({ text, gated: true, ...(path && !text.startsWith("name: Set up") ? { part: path } : {}) }));
  });
}

/** The words that show a workflow runs a command: `cargo test`, `pytest`, `go vet`. */
function markOf(command) {
  const words = command.split(/\s+/).filter((w) => !w.startsWith("-"));
  const at = words.findIndex((w) => /^(?:python3?|uv|poetry|bundle|run|exec|php)$/.test(w) === false);
  return words.slice(at, at + (/^(?:cargo|go|dotnet|mix|dart|flutter|swift|deno|mvn|gradle)$/.test(words[at]) ? 2 : 1)).join(" ");
}

/** What a part needs and a workflow text has nothing of, each by name. */
export function missingIn(part, text) {
  if (part.stack === "Node") return text.includes(part.path) ? [] : [`Node checks in ${part.path}`];
  if (part.own) return text.includes(part.path || part.stack) ? [] : [part.stack];
  const scan = { Rust: /cargo[ -]audit/, Go: /govulncheck/, PHP: /composer audit/, Python: /pip-audit/ }[part.stack];
  const lacking = workOf(part).checks.filter(([, run]) => !text.includes(markOf(run))).map(([id]) => id);
  return [...lacking, ...(scan && !scan.test(text) ? ["package scan"] : [])].map((id) => checkName(id, part));
}
