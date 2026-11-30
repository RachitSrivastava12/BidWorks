import { defineConfig } from "vitest/config";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import path from "node:path";

const root = process.cwd();
const fileEnv: Record<string, string> = existsSync(path.join(root, ".env"))
  ? (parseEnv(readFileSync(path.join(root, ".env"), "utf8")) as Record<string, string>)
  : {};
const testDb =
  process.env.TEST_DATABASE_URL ??
  fileEnv.TEST_DATABASE_URL ??
  "postgresql://bidworks:bidworks@localhost:5434/bidworks_test?schema=public";

process.env.TEST_DATABASE_URL = testDb; // read by tests/support/global-setup.ts (runs in the main process)

const alias = {
  "@": path.resolve(root, "src"),
  "server-only": path.resolve(root, "tests/support/empty.ts"),
};

const sharedEnv = {
  ...fileEnv,
  NODE_ENV: "test",
  BIDWORKS_DISABLE_QUEUE: "1",
  LOG_LEVEL: "silent",
  EMAIL_SINK_SMTP_URL: "", // tests never talk to a mail server
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
          env: { ...sharedEnv, DATABASE_URL: testDb },
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          env: { ...sharedEnv, DATABASE_URL: testDb },
          globalSetup: ["tests/support/global-setup.ts"],
          testTimeout: 60_000,
          hookTimeout: 120_000,
          fileParallelism: false,
        },
      },
    ],
  },
});
