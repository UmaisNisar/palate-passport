import { defineConfig } from "@playwright/test"

// Runs against the local stack by default; set E2E_BASE_URL to test a deployment instead.
// Uses Playwright's bundled headless Chromium only.
const external = !!process.env.E2E_BASE_URL

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173", trace: "retain-on-failure" },
  webServer: external
    ? undefined
    : [
        { command: "dotnet run --project ../server/src/PalatePassport.Api --launch-profile http", url: "http://localhost:5180/health", reuseExistingServer: true, timeout: 180_000 },
        { command: "npm run dev", url: "http://localhost:5173", reuseExistingServer: true, timeout: 60_000 },
      ],
})
