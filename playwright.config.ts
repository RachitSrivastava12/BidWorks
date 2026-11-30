import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const E2E_DB =
  process.env.E2E_DATABASE_URL ?? "postgresql://bidworks:bidworks@localhost:5434/bidworks_e2e?schema=public";
export const BASE_URL = `http://localhost:${PORT}`;

/**
 * E2E tests run the production build (`pnpm build` first) against a dedicated database that is
 * migrated and re-seeded with demo data in global setup.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: BASE_URL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      testIgnore: /responsive\.spec\.ts/,
    },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `${BASE_URL}/robots.txt`, // health returns 503 until global setup has created the e2e database
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      DATABASE_URL: E2E_DB,
      APP_URL: BASE_URL,
      NODE_ENV: "production",
      SHOW_DEMO_CREDENTIALS: "true",
      AUTH_TRUST_HOST: "true",
    } as Record<string, string>,
  },
});
