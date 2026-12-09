import { expect, test } from "@playwright/test";
import { current, highlighted, openArcade, toSidebar } from "./helpers";

const SECTIONS = ["Home", "PlayStation", "Xbox", "Switch", "Store", "PlayStation 3"];

test.beforeEach(async ({ page }) => openArcade(page));

test("opens on Home with every section in the sidebar", async ({ page }) => {
  expect(await current(page)).toBe("Home");
  for (const name of SECTIONS) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
});

test("clicking a section opens it", async ({ page }) => {
  for (const name of [...SECTIONS].reverse()) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(() => current(page)).toBe(name);
  }
});

test("the keyboard moves along the sidebar and opens a section", async ({ page }) => {
  await toSidebar(page);
  const start = await highlighted(page);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => highlighted(page)).not.toBe(start);
  const next = await highlighted(page);
  await page.keyboard.press("Enter");
  await expect.poll(() => current(page)).toBe(next);
});

test("the sidebar tucks away with B and stays that way after a reload", async ({ page }) => {
  const rail = page.locator(".rail");
  await page.keyboard.press("b");
  await expect(rail).toHaveAttribute("data-shown", "0");
  await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  await page.reload();
  await expect(page.locator(".rail")).toHaveAttribute("data-shown", "0");
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(page.locator(".rail")).toHaveAttribute("data-shown", "1");
});

test("/ opens All games and Escape closes it", async ({ page }) => {
  await page.keyboard.press("/");
  await expect(page.getByText("All games", { exact: true }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByText("All games", { exact: true })).toHaveCount(0);
});

test("C opens the control menu and Escape closes it", async ({ page }) => {
  await page.keyboard.press("c");
  const chip = page.locator('[title="Sidebar showing"], [title="Sidebar hidden"]');
  await expect(chip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chip).toHaveCount(0);
});

test("typing in a search box doesn't steer Arcade", async ({ page }) => {
  await page.keyboard.press("/");
  const box = page.getByRole("searchbox").or(page.getByPlaceholder(/search/i)).first();
  await box.click();
  await box.pressSequentially("b");
  await expect(page.locator(".rail")).toHaveAttribute("data-shown", "1");
});
