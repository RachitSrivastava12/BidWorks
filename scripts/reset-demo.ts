/**
 * Safe demo reset: removes ONLY organizations flagged isDemo (and their demo users), then re-seeds.
 * Non-demo organizations are never touched. Refuses to run in production unless ALLOW_DEMO_RESET=true.
 *   pnpm db:reset-demo
 */
import { execSync } from "node:child_process";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_RESET !== "true") {
  console.error("Refusing to reset demo data in production. Set ALLOW_DEMO_RESET=true to confirm.");
  process.exit(1);
}
// The seed itself deletes existing demo organizations (isDemo = true) before recreating them.
execSync("pnpm db:seed", { stdio: "inherit" });
console.log("Demo data reset complete.");
