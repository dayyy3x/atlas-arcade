import { expect, type Page } from "@playwright/test";

/** Opens Arcade and waits until it can be steered. */
export async function openArcade(page: Page) {
  await page.goto("/arcade");
  await expect(page.locator('.rail-b[aria-current="page"]')).toBeVisible({ timeout: 60_000 });
}

export const current = (page: Page) => page.locator('.rail-b[aria-current="page"]').getAttribute("aria-label");
export const highlighted = (page: Page) => page.locator('.rail-b[data-focus="1"]').getAttribute("aria-label");

/** Keyboard left until the highlight is on the sidebar. */
export async function toSidebar(page: Page) {
  for (let i = 0; i < 12; i++) {
    if (await page.locator('.rail-b[data-focus="1"]').count()) return;
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(120);
  }
  throw new Error("the highlight never reached the sidebar");
}

/**
 * A pretend controller: tests flip its buttons and the page reads it through the normal
 * Gamepad API, frame by frame, exactly as it reads a real one.
 */
export async function plugInController(page: Page) {
  await page.addInitScript(() => {
    const state = { buttons: Array.from({ length: 17 }, () => false), axes: [0, 0, 0, 0] };
    (window as unknown as { __pad: typeof state }).__pad = state;
    const pad = () => ({
      id: "Test controller (STANDARD GAMEPAD)", index: 0, connected: true, mapping: "standard", timestamp: performance.now(),
      buttons: state.buttons.map((pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 })),
      axes: [...state.axes], vibrationActuator: null,
    });
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad(), null, null, null], configurable: true });
  });
}

/** Press and let go of one controller button. */
export async function tap(page: Page, button: number) {
  await page.evaluate((b) => { (window as unknown as { __pad: { buttons: boolean[] } }).__pad.buttons[b] = true; }, button);
  await page.waitForTimeout(90);
  await page.evaluate((b) => { (window as unknown as { __pad: { buttons: boolean[] } }).__pad.buttons[b] = false; }, button);
  await page.waitForTimeout(160);
}
export const PAD = { A: 0, B: 1, Y: 3, LB: 4, RB: 5, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, GUIDE: 16 } as const;
