import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { kitFixture, type KitFixture } from "../test/kit-fixture";
import { closeApp, launchApp, type LaunchedApp, runAxe } from "./helpers";

// The list of disciplines: every job of a one-person software company and the best
// skills for each, found by word, by stage, and by what you can't do alone.

let fx: KitFixture | null = null;
let launched: LaunchedApp | null = null;

test.afterEach(async () => {
  if (launched) await closeApp(launched);
  fx?.remove();
  launched = fx = null;
});

for (const theme of ["light", "dark"] as const)
  test(`you can find a discipline by word, filter and stage (${theme})`, async () => {
    fx = kitFixture();
    launched = await launchApp({
      repos: [{ path: fx.repo, name: "kit-repo" }],
      settings: { theme },
    });
    const { page } = launched;
    const shot = async (name: string) => {
      const dir = process.env.SCREENSHOT_DIR;
      if (dir)
        await page.screenshot({ path: join(dir, `${name}-${theme}.png`) });
    };
    await page.getByRole("button", { name: /^kit-repo/ }).click();
    await page.getByRole("tab", { name: "Disciplines" }).click();
    const panel = page.locator("#panel-disciplines");
    const rows = panel.getByRole("heading", { level: 4 });
    const all = await rows.count();
    expect(all).toBeGreaterThan(50);
    await shot("disciplines");

    await panel.getByRole("button", { name: /^Prove it/ }).click();
    await expect(
      panel.getByRole("heading", { name: "Prove it" }),
    ).toBeInViewport();
    await shot("disciplines-stage");

    const search = panel.getByRole("searchbox");
    await search.fill("stripe");
    await expect(rows).toHaveText(["Payments"]);
    await expect(panel.getByRole("status")).toHaveText("1 found");
    await expect(
      panel.getByRole("link", { name: "stripe-best-practices" }),
    ).toHaveAttribute("href", /^https:\/\/github\.com\/stripe\//);

    await search.fill("zzz");
    await expect(panel.getByText("Nothing matches “zzz”.")).toBeVisible();

    await search.fill("");
    const person = panel.getByRole("button", { name: /^Needs someone else/ });
    await person.click();
    await expect(person).toHaveAttribute("aria-pressed", "true");
    expect(await rows.count()).toBeLessThan(all);
    await expect(
      panel.getByText("A lawyer writes your master contract once"),
    ).toBeVisible();
    await shot("disciplines-person");
    expect(await runAxe(page)).toEqual([]);
  });
