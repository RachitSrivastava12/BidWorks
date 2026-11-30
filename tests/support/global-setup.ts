import { execSync } from "node:child_process";
import { Client } from "pg";

/** Create the isolated test database (if needed) and apply migrations. Never touches the dev database. */
export default async function setup() {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  const dbName = url.pathname.slice(1);
  if (!/test/.test(dbName))
    throw new Error(`Refusing to run integration tests against non-test database "${dbName}"`);
  const admin = new URL(url.toString());
  admin.pathname = "/postgres";
  admin.search = "";
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  const exists = await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
  if (!exists.rowCount) await c.query(`CREATE DATABASE "${dbName.replace(/"/g, "")}"`);
  await c.end();
  execSync("pnpm prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url.toString() },
  });
}
