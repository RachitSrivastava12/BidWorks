import { execSync } from "node:child_process";
import { Client } from "pg";

export default async function globalSetup() {
  const url = new URL(
    process.env.E2E_DATABASE_URL ??
      "postgresql://bidworks:bidworks@localhost:5434/bidworks_e2e?schema=public",
  );
  const name = url.pathname.slice(1);
  if (!/e2e|test/.test(name)) throw new Error(`Refusing to reset non-e2e database ${name}`);
  const admin = new URL(url.toString());
  admin.pathname = "/postgres";
  admin.search = "";
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  if (!(await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [name])).rowCount)
    await c.query(`CREATE DATABASE "${name}"`);
  await c.end();
  const env = { ...process.env, DATABASE_URL: url.toString() };
  execSync("pnpm prisma migrate deploy", { stdio: "inherit", env });
  execSync("pnpm db:seed", { stdio: "inherit", env: { ...env, LOG_LEVEL: "warn" } });
}
