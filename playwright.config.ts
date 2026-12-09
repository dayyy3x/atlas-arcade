import { defineConfig, devices } from "@playwright/test";

// Starts Arcade on its own port and drives it in Chromium. The tests need no games,
// accounts or emulators: they check navigation, which works with empty libraries.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:3011",
    viewport: { width: 1600, height: 900 },
    trace: "retain-on-failure",
    // Sound is allowed without a click, so the "press a key for sound" prompt stays away.
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } } }],
  webServer: { command: "npx next dev -H 127.0.0.1 -p 3011", url: "http://127.0.0.1:3011/arcade", timeout: 180_000, reuseExistingServer: !process.env.CI },
});
