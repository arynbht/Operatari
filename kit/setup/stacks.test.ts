import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { findStacks, unknownLanguages } from "./stacks.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "stacks-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
const where = (files: Record<string, string>) => findStacks(repo(files)).map((s) => `${s.stack} in ${s.path || "."}`);
/** The commands of the one stack in a repo, as typed. */
const typed = (files: Record<string, string>) => {
  const [only] = findStacks(repo(files));
  return Object.fromEntries(
    Object.entries(only?.commands ?? {}).flatMap(([k, v]) => (v ? [[k, (v as string[]).join(" ")]] : [])),
  );
};

describe("findStacks", () => {
  it("finds both halves of a desktop app", () => {
    expect(where({ "package.json": "{}", "src-tauri/Cargo.toml": "" })).toEqual(["Node in .", "Rust in src-tauri"]);
  });

  it("finds each part of a repo with several, wherever they live", () => {
    const files = { "apps/web/package.json": "{}", "services/api/pyproject.toml": "", "services/jobs/go.mod": "", "mobile/pubspec.yaml": "" };
    expect(where(files).sort()).toEqual(["Dart in mobile", "Go in services/jobs", "Node in apps/web", "Python in services/api"]);
  });

  it("counts a workspace once, and a part with its own lockfile as its own", () => {
    expect(where({ "package.json": "{}", "packages/a/package.json": "{}" })).toEqual(["Node in ."]);
    expect(where({ "Cargo.toml": "", "crates/a/Cargo.toml": "" })).toEqual(["Rust in ."]);
    expect(where({ "package.json": "{}", "site/package.json": "{}", "site/package-lock.json": "{}" })).toEqual(["Node in .", "Node in site"]);
  });

  it("does not look in packages, builds or test data", () => {
    expect(where({ "node_modules/x/go.mod": "", "test/fixtures/Cargo.toml": "", "target/Gemfile": "" })).toEqual([]);
  });

  it.each([
    ["Rust", { "Cargo.toml": "" }, { lint: "cargo clippy --all-targets -- -D warnings", tests: "cargo test" }],
    ["Go", { "go.mod": "" }, { lint: "go vet ./...", tests: "go test ./..." }],
    ["Python with uv", { "pyproject.toml": "[tool.ruff]\n[tool.mypy]\n[tool.pytest.ini_options]", "uv.lock": "" }, { lint: "uv run ruff check .", typecheck: "uv run mypy .", tests: "uv run pytest -q" }],
    ["plain Python", { "requirements.txt": "flask", "tests/a.py": "" }, { tests: "python -m unittest" }],
    ["Django", { "requirements.txt": "django", "manage.py": "" }, { tests: "python manage.py test" }],
    ["Rails", { Gemfile: "gem 'rubocop'", "bin/rails": "" }, { lint: "bundle exec rubocop", tests: "ruby bin/rails test" }],
    ["Laravel", { "composer.json": '{"require-dev":{"laravel/pint":"1"}}', artisan: "" }, { install: "composer install --no-interaction --prefer-dist", lint: "php vendor/bin/pint --test", tests: "php artisan test" }],
    ["Java with Maven", { "pom.xml": "", mvnw: "" }, { tests: "./mvnw -q verify" }],
    ["Kotlin with Gradle", { "build.gradle.kts": "", gradlew: "" }, { tests: "./gradlew check" }],
    [".NET", { "App.sln": "" }, { typecheck: "dotnet build", tests: "dotnet test" }],
    ["Elixir", { "mix.exs": "{:credo, \"~> 1\"}" }, { install: "mix deps.get", lint: "mix credo", typecheck: "mix compile --warnings-as-errors", tests: "mix test" }],
    ["Flutter", { "pubspec.yaml": "dependencies:\n  flutter:\n", "test/a.dart": "" }, { install: "flutter pub get", lint: "flutter analyze", tests: "flutter test" }],
    ["Swift", { "Package.swift": "" }, { typecheck: "swift build", tests: "swift test" }],
    ["Deno", { "deno.json": "{}" }, { lint: "deno lint", typecheck: "deno check .", tests: "deno test" }],
    ["C++ with a Makefile", { Makefile: "CXX := g++\nlint:\n\tclang-tidy\ntest: build\n\t./run\n" }, { lint: "make lint", tests: "make test" }],
  ])("knows how to check %s", (_, files, commands) => {
    expect(typed(files)).toEqual(commands);
  });
});

describe("unknownLanguages", () => {
  const inGit = (files: Record<string, string>) => {
    const dir = repo(files);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "-A"], { cwd: dir });
    return unknownLanguages(dir);
  };
  const many = (ext: string) => Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`engine/f${n}.${ext}`, ""]));

  it("names a language it has no commands for, and not a few loose scripts", () => {
    expect(inGit({ ...many("zig"), "x.py": "" })).toEqual([{ language: "Zig", files: 5, such: "engine/f1.zig" }]);
  });

  it("names code whose manifest is missing, and nothing once the stack is found", () => {
    expect(inGit(many("py")).map((l) => l.language)).toEqual(["Python"]);
    expect(inGit({ ...many("py"), "engine/pyproject.toml": "" })).toEqual([]);
  });
});
