import { expect, test } from "@playwright/test";
import { PAD, current, highlighted, openArcade, plugInController, tap } from "./helpers";

test.beforeEach(async ({ page }) => {
  await plugInController(page);
  await openArcade(page);
});

test("the d-pad reaches the sidebar, moves along it, and A opens a section", async ({ page }) => {
  for (let i = 0; i < 12 && !(await page.locator('.rail-b[data-focus="1"]').count()); i++) await tap(page, PAD.LEFT);
  await expect(page.locator('.rail-b[data-focus="1"]')).toHaveCount(1);
  const start = await highlighted(page);
  await tap(page, PAD.DOWN);
  await expect.poll(() => highlighted(page)).not.toBe(start);
  const next = await highlighted(page);
  await tap(page, PAD.A);
  await expect.poll(() => current(page)).toBe(next);
});

test("the guide button opens and B closes the control menu", async ({ page }) => {
  await tap(page, PAD.GUIDE);
  const chip = page.locator('[title="Sidebar showing"], [title="Sidebar hidden"]');
  await expect(chip).toBeVisible();
  await tap(page, PAD.B);
  await expect(chip).toHaveCount(0);
});

test("the right shoulder moves Home to the next section", async ({ page }) => {
  expect(await current(page)).toBe("Home");
  await tap(page, PAD.RB);
  await expect.poll(() => current(page)).toBe("PlayStation");
});

test("the first press during a boot animation only skips it", async ({ page }) => {
  await tap(page, PAD.RB);
  await expect.poll(() => current(page)).toBe("PlayStation");
  // Skips the PlayStation start-up if it's playing; the section stays put either way.
  await tap(page, PAD.A);
  expect(await current(page)).toBe("PlayStation");
});

test("holding the stick keeps moving", async ({ page }) => {
  for (let i = 0; i < 12 && !(await page.locator('.rail-b[data-focus="1"]').count()); i++) await tap(page, PAD.LEFT);
  const start = await highlighted(page);
  await page.evaluate(() => { (window as unknown as { __pad: { axes: number[] } }).__pad.axes[1] = 0.95; });
  await page.waitForTimeout(700);
  await page.evaluate(() => { (window as unknown as { __pad: { axes: number[] } }).__pad.axes[1] = 0; });
  const names = await page.locator(".rail-b").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const end = await highlighted(page);
  expect(names.indexOf(end) - names.indexOf(start)).toBeGreaterThanOrEqual(2);
});
