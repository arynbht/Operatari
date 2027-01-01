// Every language a repo uses, where it lives, and the commands that check it. The check
// commands (operatari.json), the CI template and the checklist all read this, so a repo in
// any language, or in several, is checked whole.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set(["node_modules", "target", "dist", "build", "out", "vendor", "skills", "test", "tests", "fixtures", "examples", "docs"]);
const DEPTH = 3;
/** Fewer files than this in a language nothing covers are scripts, not a part of the app. */
const ENOUGH = 5;

const read = (...p) => {
  try {
    return readFileSync(join(...p), "utf8");
  } catch {
    return "";
  }
};
const named = (...names) => (files) => files.find((f) => names.includes(f));
const ending = (...ends) => (files) => files.find((f) => ends.some((e) => f.endsWith(e)));

/** How a Python repo starts its tools. */
function pythonRun(has) {
  if (has("uv.lock")) return ["uv", "run"];
  if (has("poetry.lock")) return ["poetry", "run"];
  return ["python", "-m"];
}

function pythonTests({ has, run, pytest }) {
  if (pytest) return [...run, "pytest", "-q"];
  const py = run[0] === "python" ? ["python"] : [...run, "python"];
  if (has("manage.py")) return [...py, "manage.py", "test"];
  return has("tests") || has("test") ? [...py, "-m", "unittest"] : undefined;
}

function python({ dir, has }) {
  const text = ["pyproject.toml", "setup.cfg", "requirements.txt", "requirements-dev.txt"].map((f) => read(dir, f)).join("\n");
  const run = pythonRun(has);
  const uses = (tool, ...files) => files.some(has) || new RegExp(`\\b${tool}\\b`).test(text);
  const typecheck = ["mypy", "pyright"].find((t) => uses(t, `${t}.ini`, `${t}config.json`));
  return {
    lint: uses("ruff", "ruff.toml", ".ruff.toml") ? [...run, "ruff", "check", "."] : uses("flake8", ".flake8") ? [...run, "flake8"] : undefined,
    typecheck: typecheck && [...run, typecheck, ...(typecheck === "mypy" ? ["."] : [])],
    tests: pythonTests({ has, run, pytest: uses("pytest", "pytest.ini", "conftest.py") }),
  };
}

function php({ dir, has }) {
  const text = read(dir, "composer.json");
  const bin = (name, ...args) => (text.includes(`/${name}"`) ? ["php", `vendor/bin/${name}`, ...args] : undefined);
  return {
    install: ["composer", "install", "--no-interaction", "--prefer-dist"],
    lint: bin("pint", "--test"),
    typecheck: /\/(?:phpstan|larastan)"/.test(text) ? ["php", "vendor/bin/phpstan", "analyse"] : undefined,
    tests: has("artisan") ? ["php", "artisan", "test"] : (bin("pest") ?? bin("phpunit")),
  };
}

function ruby({ dir, has }) {
  const text = read(dir, "Gemfile") + read(dir, "Gemfile.lock");
  const exec = (...argv) => ["bundle", "exec", ...argv];
  return {
    lint: text.includes("rubocop") ? exec("rubocop") : undefined,
    typecheck: text.includes("sorbet") ? exec("srb", "tc") : undefined,
    tests: has("spec") || text.includes("rspec") ? exec("rspec") : has("bin/rails") ? ["ruby", "bin/rails", "test"] : has("Rakefile") ? exec("rake", "test") : undefined,
  };
}

function jvm({ has }) {
  if (has("pom.xml")) return { tests: [has("mvnw") ? "./mvnw" : "mvn", "-q", "verify"] };
  // Gradle's `check` is its lint, its type check and its tests in one.
  return { tests: [has("gradlew") ? "./gradlew" : "gradle", "check"] };
}

function elixir({ dir }) {
  return {
    install: ["mix", "deps.get"],
    lint: read(dir, "mix.exs").includes(":credo") ? ["mix", "credo"] : ["mix", "format", "--check-formatted"],
    typecheck: ["mix", "compile", "--warnings-as-errors"],
    tests: ["mix", "test"],
  };
}

function dart({ dir, has }) {
  const tool = /\bflutter\s*:/.test(read(dir, "pubspec.yaml")) ? "flutter" : "dart";
  return { install: [tool, "pub", "get"], lint: [tool, "analyze"], tests: has("test") ? [tool, "test"] : undefined };
}

/** The targets a Makefile, a justfile or a Taskfile has for the checks: what the owner runs by hand. */
function runner(tool, file, target) {
  return ({ dir }) => {
    const text = read(dir, file);
    const first = (...names) => {
      const name = names.find((n) => target(n).test(text));
      return name && [tool, name];
    };
    return { lint: first("lint"), typecheck: first("typecheck", "types"), tests: first("test", "tests", "check") };
  };
}
const TARGET = (n) => new RegExp(`^${n}\\b[^\\n=]*:(?!=)`, "m");

/**
 * [stack, its manifest among a folder's files, its commands, the endings of its source].
 * Node's commands come from check-commands.mjs, which reads the repo's own scripts.
 */
export const STACKS = [
  { stack: "Node", manifest: named("package.json"), ext: ["js", "jsx", "ts", "tsx", "mjs", "cjs", "vue", "svelte", "astro"], own: (files) => ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"].some((f) => files.includes(f)) },
  { stack: "Deno", manifest: named("deno.json", "deno.jsonc"), ext: [], commands: () => ({ lint: ["deno", "lint"], typecheck: ["deno", "check", "."], tests: ["deno", "test"] }) },
  { stack: "Python", manifest: named("pyproject.toml", "requirements.txt", "setup.py", "Pipfile"), ext: ["py"], commands: python },
  { stack: "Go", manifest: named("go.mod"), ext: ["go"], own: () => true, commands: () => ({ lint: ["go", "vet", "./..."], tests: ["go", "test", "./..."] }) },
  { stack: "Rust", manifest: named("Cargo.toml"), ext: ["rs"], commands: () => ({ lint: ["cargo", "clippy", "--all-targets", "--", "-D", "warnings"], tests: ["cargo", "test"] }) },
  { stack: "Ruby", manifest: named("Gemfile"), ext: ["rb"], commands: ruby },
  { stack: "PHP", manifest: named("composer.json"), ext: ["php"], commands: php },
  { stack: "Java or Kotlin", manifest: named("pom.xml", "build.gradle", "build.gradle.kts"), ext: ["java", "kt", "scala", "groovy"], commands: jvm },
  { stack: ".NET", manifest: ending(".sln", ".slnx", ".csproj", ".fsproj"), ext: ["cs", "fs", "vb"], commands: () => ({ typecheck: ["dotnet", "build"], tests: ["dotnet", "test"] }) },
  { stack: "Elixir", manifest: named("mix.exs"), ext: ["ex", "exs"], commands: elixir },
  { stack: "Dart", manifest: named("pubspec.yaml"), ext: ["dart"], commands: dart },
  { stack: "Swift", manifest: named("Package.swift"), ext: ["swift"], commands: () => ({ typecheck: ["swift", "build"], tests: ["swift", "test"] }) },
];
/** For a folder none of the above is in, such as a C++ project. */
const RUNNERS = [
  ["Makefile", "make", TARGET],
  ["makefile", "make", TARGET],
  ["justfile", "just", TARGET],
  ["Taskfile.yml", "task", (n) => new RegExp(`^  ${n}\\s*:`, "m")],
];
/** Languages with no manifest of their own to look for. */
const OTHER_LANGUAGES = { c: "C", cc: "C++", cpp: "C++", cxx: "C++", m: "Objective-C", zig: "Zig", hs: "Haskell", ml: "OCaml", clj: "Clojure", lua: "Lua", r: "R", jl: "Julia", nim: "Nim", erl: "Erlang", gleam: "Gleam", sol: "Solidity", tf: "Terraform", pl: "Perl" };

/** The repo's folders, its root first, each as `{ path, files }`. */
function foldersOf(dir, depth = DEPTH, path = "") {
  let entries;
  try {
    entries = readdirSync(join(dir, path), { withFileTypes: true });
  } catch {
    return [];
  }
  const files = entries.map((e) => e.name);
  if (depth === 0) return [{ path, files }];
  const inside = entries
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && !SKIP.has(d.name))
    .flatMap((d) => foldersOf(dir, depth - 1, path ? `${path}/${d.name}` : d.name));
  return [{ path, files }, ...inside];
}

const isUnder = (path, parent) => path !== parent && (parent === "" || path.startsWith(`${parent}/`));

/** A folder's own tool runner, when no stack is in it. */
function runnerOf(dir, files) {
  const found = RUNNERS.find(([file]) => files.includes(file));
  if (!found) return undefined;
  const [file, tool, target] = found;
  return { manifest: file, commands: runner(tool, file, target)({ dir }) };
}

/**
 * Every stack, as `{ stack, path, manifest, commands }`, the root's first. A folder inside
 * another of the same stack is part of it (a workspace), unless it stands on its own.
 * Node's `commands` are left out. At the root a tool runner counts when no stack is there.
 */
export function findStacks(dir) {
  const folders = foldersOf(dir);
  const found = [];
  for (const { path, files } of folders)
    for (const { stack, manifest, commands, own } of STACKS) {
      const file = manifest(files);
      const inside = found.some((f) => f.stack === stack && isUnder(path, f.path));
      if (!file || (inside && !own?.(files))) continue;
      const at = join(dir, path);
      found.push({ stack, path, manifest: path ? `${path}/${file}` : file, commands: commands?.({ dir: at, has: (f) => existsSync(join(at, f)) }) });
    }
  const root = found.some((f) => f.path === "") ? undefined : runnerOf(dir, folders[0]?.files ?? []);
  return root ? [{ stack: root.manifest, path: "", ...root }, ...found] : found;
}

function trackedFiles(dir) {
  try {
    return execFileSync("git", ["ls-files"], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).split("\n");
  } catch {
    return [];
  }
}

const ENDINGS = new Set([...STACKS.flatMap((s) => s.ext), ...Object.keys(OTHER_LANGUAGES), "sql"]);
/** Whether a path is a file of code, by its ending. */
export const isSource = (file) => ENDINGS.has(/\.(\w+)$/.exec(file)?.[1]?.toLowerCase());

/** Languages with source files in git that no stack found covers: `[{ language, files, such }]`. */
export function unknownLanguages(dir, stacks = findStacks(dir)) {
  const known = new Map(STACKS.flatMap((s) => s.ext.map((e) => [e, s.stack])));
  const have = new Set(stacks.map((s) => s.stack));
  if (have.has("Deno")) have.add("Node");
  const seen = new Map();
  for (const file of trackedFiles(dir)) {
    if (file.split("/").some((part) => SKIP.has(part) || part.startsWith("."))) continue;
    const ext = /\.(\w+)$/.exec(file)?.[1]?.toLowerCase();
    const language = known.get(ext) ?? OTHER_LANGUAGES[ext];
    if (!language || have.has(language)) continue;
    const at = seen.get(language) ?? { language, files: 0, such: file };
    at.files += 1;
    seen.set(language, at);
  }
  return [...seen.values()].filter((l) => l.files >= ENOUGH);
}
