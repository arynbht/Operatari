// Health says what in the setup no longer fits the code, with the kit's real
// comparison, laid out as /setup installs it on a machine.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { kitFixture, type KitFixture } from "../test/kit-fixture";
import { closeApp, launchApp, runAxe, type LaunchedApp } from "./helpers";

const KIT = join(dirname(fileURLToPath(import.meta.url)), "../../../kit/setup");

let fx: KitFixture;
let machine: string;
let launched: LaunchedApp | null = null;

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: fx.repo, encoding: "utf8" });

function write(file: string, text: string): void {
  mkdirSync(dirname(join(fx.repo, file)), { recursive: true });
  writeFileSync(join(fx.repo, file), text);
}

const settings = (leave: string[]) =>
  write("operatari.json", JSON.stringify({ setup: { leave } }));

test.beforeEach(() => {
  fx = kitFixture();
  machine = mkdtempSync(join(tmpdir(), "operatari-e2e-kit-"));
  cpSync(KIT, join(machine, "skills", "setup"), { recursive: true });
  settings([]);
  write("package.json", JSON.stringify({ scripts: { test: "vitest run" } }));
  write("src/billing/charge.ts", "export const charge = 1;\n");
  git("add", "-A");
});

test.afterEach(async () => {
  if (launched) await closeApp(launched);
  launched = null;
  fx.remove();
  rmSync(machine, { recursive: true, force: true });
});

async function openHealth(env: Record<string, string> = {}): Promise<Page> {
  launched = await launchApp({
    repos: [{ path: fx.repo, name: "kit-repo" }],
    env,
  });
  const { page } = launched;
  await page.getByRole("button", { name: /^kit-repo/ }).click();
  await page.getByRole("tab", { name: "Health" }).click();
  return page;
}

/** What `setup.leave` takes to keep each of them as it is. */
function everyGap(): string[] {
  const { stdout } = spawnSync(
    process.execPath,
    [join(machine, "skills", "setup", "drift.mjs"), fx.repo, "--json"],
    {
      encoding: "utf8",
      env: { ...process.env, OPERATARI_KIT_TARGET: machine },
    },
  );
  const { found } = JSON.parse(stdout) as { found: { ids: string[] }[] };
  return found.flatMap((f) => f.ids);
}

const gaps = (page: Page) =>
  page.getByRole("region", { name: "Setup no longer fits the code" });
const cantTell = (page: Page) =>
  page.getByText(/^Can't tell whether the setup still fits the code/);

test("each gap is said with the /setup part that settles it, until it's settled", async () => {
  const before = git("status", "--porcelain");
  const page = await openHealth({ OPERATARI_KIT_TARGET: machine });
  const money = gaps(page)
    .getByRole("listitem")
    .filter({ hasText: "These look like money" });
  await expect(money).toContainText("src/billing/**");
  await expect(money).toContainText("/setup security");
  await expect(
    gaps(page)
      .getByRole("listitem")
      .filter({ hasText: "GitHub checks nothing" }),
  ).toContainText("/setup ci");
  expect(await runAxe(page)).toEqual([]);
  const dir = process.env.SCREENSHOT_DIR;
  if (dir) await page.screenshot({ path: join(dir, "setup-gaps.png") });
  expect(git("status", "--porcelain")).toBe(before);

  settings(everyGap());
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(gaps(page)).toHaveCount(0);
  await expect(cantTell(page)).toHaveCount(0);
});

test("with no kit on the machine it says it can't tell", async () => {
  const page = await openHealth();
  await expect(cantTell(page)).toContainText("this machine's kit is missing");
  await expect(gaps(page)).toHaveCount(0);
  expect(await runAxe(page)).toEqual([]);
});
