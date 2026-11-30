# Deployment

## Processes

| Role             | Command                               | Notes                                                                             |
| ---------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| Migrations       | `pnpm prisma migrate deploy`          | run before each release                                                           |
| Web              | `pnpm start`                          | listens on `$PORT` (3000); health at `/api/health` (200 ok / 503 when DB is down) |
| Worker           | `pnpm worker`                         | one or more instances; pg-boss coordinates with `SKIP LOCKED`; graceful SIGTERM   |
| Seed (demo only) | `pnpm db:seed` / `pnpm db:reset-demo` | touches only `isDemo` organizations                                               |

## Docker

```bash
docker build -t bidworks .
docker run --env-file prod.env bidworks pnpm prisma migrate deploy
docker run --env-file prod.env -p 3000:3000 bidworks            # web
docker run --env-file prod.env bidworks pnpm worker             # worker
```

Locally, `docker compose --profile app up -d --build` runs Postgres, SeaweedFS (S3), Mailpit, migrate+seed, web and
worker together (see `.env.docker`).

## Render

1. Push the repository to GitHub and create a **Blueprint** from `render.yaml` (Postgres 16, `bidworks-web`,
   `bidworks-worker`).
2. In the `bidworks-shared` environment group set: `ENCRYPTION_KEY` (`openssl rand -base64 32`), `S3_*` for an
   S3-compatible bucket (AWS S3, Cloudflare R2, Backblaze B2…; `S3_FORCE_PATH_STYLE=false` for AWS), and optionally
   `SAM_API_KEY`, `GOOGLE_*`, `QBO_*`.
3. Set `APP_URL` on both services to the web service's public URL (needed for OAuth redirect URIs and links).
4. Deploy. The web service runs `prisma migrate deploy` as its pre-deploy command; the health check is
   `/api/health`.
5. Optional demo data: open a Render shell on the web service and run `pnpm db:seed`.
6. Register OAuth redirect URIs: `${APP_URL}/api/integrations/google/callback`,
   `${APP_URL}/api/integrations/quickbooks/callback`.

## Production checklist

- `NODE_ENV=production`, private random `AUTH_SECRET` and `ENCRYPTION_KEY` (`openssl rand -base64 32`). The
  placeholder values from `.env.example` / `.env.docker` are rejected when `APP_URL` is not localhost.
- Run behind exactly one trusted reverse proxy that appends to `X-Forwarded-For` (Render does); rate limits use the
  right-most entry.
- If you expose a public demo with `SHOW_DEMO_CREDENTIALS=true`, keep it on a database containing only demo
  organizations, and schedule `pnpm db:reset-demo` (with `ALLOW_DEMO_RESET=true`) to restore it periodically.
- HTTPS only (HSTS is sent); set `APP_URL` to the HTTPS origin.
- Private bucket; if browsers reach storage on another host, set `S3_PUBLIC_ENDPOINT`.
- `EMAIL_SINK_SMTP_URL` unset or pointed at a sink; enable SMTP/Gmail per organization only when authorized.
- Never set `WEBHOOK_ALLOW_PRIVATE=true` in production.
- Do not run `db:seed` against a production database (demo reset refuses in production unless
  `ALLOW_DEMO_RESET=true`).
- Logs are JSON (pino) on stdout with secret redaction; ship them to your log platform.
- `DATABASE_URL` may carry extra parameters (e.g. `?schema=public&sslmode=require`); the job queue keeps them.
- Back up Postgres (the source of truth, including the job outbox) and the bucket.

## CI

`.github/workflows/ci.yml`: format, lint, typecheck, unit tests → integration tests (Postgres service + SeaweedFS
container) → production build → Playwright e2e → Docker image build.
