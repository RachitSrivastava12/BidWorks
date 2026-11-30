# BidWorks — Implementation checklist

`[x]` implemented and verified · `[~]` implemented with a documented limitation · `[ ]` not done.

## Foundation

- [x] pnpm, strict TypeScript 5.9 (TS 7 native preview avoided: Next.js uses the TS compiler API), lockfile committed
- [x] Next.js 16.4 App Router, React 19.3, Tailwind 4, shadcn-style components on Radix, Zod 4, Recharts 3
- [x] Prisma 6.19 (latest stable major; 8.x is RC) + PostgreSQL 16; ~60 models; NUMERIC money; FKs, uniques, indexes
- [x] Raw-SQL migration: GIN full-text index for opportunities
- [~] Local S3 is SeaweedFS (MinIO no longer publishes public images); any S3-compatible store works
- [x] Env validation, AES-256-GCM secret encryption, pino JSON logging with redaction, safe error mapping

## Modules

- [x] 1 Auth/orgs/RBAC/team/settings/notification prefs/audit/demo accounts; server-side authz; tenant isolation
- [~] 2 SAM.gov provider per official docs (not verified live — no API key); import-only BidNet/state/local; search,
  filters, saved searches with alerts, bookmarks, detail, explainable relevance
- [x] 3 Bid pipeline (Kanban + table, validated transitions, history, decisions, tasks, checklist, competitors, calendar, reminders)
- [x] 4 Estimating engine (decimal, markup vs margin, versions, compare, templates, cost codes, approval, PDF/CSV, sub-quote leveling)
- [x] 5 CRM + subcontractor quotations
- [x] 6 Projects (idempotent transactional conversion, lifecycle, schedule, budget vs actual, costs, risks, timeline)
- [x] 7 Submittals - [x] 8 Change orders (exactly-once) - [x] 9 Closeout
- [x] 10 PDF generation (9 kinds, template config, preview, versioning)
- [x] 11 Compliance (templates, checklists, verification, disclaimer)
- [~] 12 Google Workspace (OAuth+PKCE, gmail.send, drive.file, demo adapter) — not verified live
- [~] 13 QuickBooks Online (OAuth, sandbox/prod, mapping, approval-gated invoices, expense import, demo adapter) — not verified live
- [x] 14 File management - [x] 15 Analytics - [x] 16 Automations + signed webhooks + SSRF guard
- [x] 17 CSV import/export - [x] 18 Public website - [x] 19 Subcontractor portal - [x] 20 UI/UX
- [x] 21 DB & security - [x] 22 Worker (pg-boss, outbox sweeper, schedules, graceful shutdown)
- [x] 23 Demo seed + safe reset - [x] 24 Tests - [x] 25 Deployment artifacts - [x] 26 Documentation

## Defects found and fixed during validation

- Analytics funnel showed >100% conversion when imported history skipped stages → cumulative funnel.
- `parseDate` skipped the plausible-year check for date-only strings.
- Automation tasks failed (FK error) when the triggering entity no longer existed → link only verified records;
  execution errors now record a concise message instead of raw ORM output.
- Server pages passed function props / Decimal objects to client components → serializable `redirectTo` templates,
  explicit field picks.
- Action side effects (toast/redirect) were lost when revalidation unmounted the triggering form → handled inside
  the action wrapper.
- Bid stage dialog kept a stale default stage after a transition → reset on open.
- Client components called `Date.now()` during render (hydration risk) → computed on the server.
- Worker logs were labeled "web" (import hoisting) → process name set in a first import.
- Docker runtime user could not read corepack's pnpm cache → shared read-only `COREPACK_HOME`.

## Final validation (run locally, 2026-11-30)

| Step                                                                                        | Result                                                                                            |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                                            | ✅                                                                                                |
| Infrastructure (`docker compose up -d postgres s3 mailpit`)                                 | ✅                                                                                                |
| `pnpm db:migrate` / `pnpm db:seed`                                                          | ✅ (seed ≈2 s; 34 opportunities, 21 bids, 6 projects, …)                                          |
| `pnpm format:check`                                                                         | ✅                                                                                                |
| `pnpm lint`                                                                                 | ✅ 0 problems                                                                                     |
| `pnpm typecheck`                                                                            | ✅                                                                                                |
| `pnpm test` (unit)                                                                          | ✅ 61 passed                                                                                      |
| `pnpm test:integration`                                                                     | ✅ 36 passed (real Postgres + S3)                                                                 |
| `pnpm build`                                                                                | ✅                                                                                                |
| `pnpm test:e2e` (production build)                                                          | ✅ 11 passed (12 business flows + authz + mobile)                                                 |
| Production start + `/api/health`                                                            | ✅ `{"status":"ok","checks":{"database":true,"storage":true}}` via `docker compose --profile app` |
| Browser review (all internal pages desktop; key pages at 390 px)                            | ✅ no console errors                                                                              |
| Worker: automation + email jobs processed, Mailpit received mail, SIGTERM graceful shutdown | ✅                                                                                                |
| Signed-URL download through containerized app                                               | ✅                                                                                                |
| `git diff --check`                                                                          | ✅                                                                                                |
| GitHub Actions CI                                                                           | [~] defined, YAML-validated; not executed on GitHub from this environment                         |

## Frontend design refinement (2026-11-30)

- [x] Public site redesign: photographic hero, company overview, service-line cards, featured portfolio (DB),
      government capabilities (DB identifiers + credentials), delivery process, open subcontractor scopes (DB),
      contact band, multi-column footer; redesigned service, federal, portfolio (with service filter), project,
      capabilities, about, contact, portal and request pages; new `/credits` page
- [x] Photography: 8 Wikimedia Commons images (CC BY 2.0 / CC BY-SA 3.0 / 4.0), license verified via API,
      resized to WebP (≈30–350 KB), explicit dimensions (no layout shift), every use labeled "Representative photo"
      and credited (`src/content/photos.ts`, `IMAGE-CREDITS.md`); no `sharp` dependency added
- [x] Internal polish: grouped sidebar with active indicator and white focus ring, sticky header with org/role,
      page headers with breadcrumbs, refined tables (scroll regions are focusable), dot status badges, cards,
      dialogs (scrollable body, subtle motion), toasts, skeleton loading, dashed empty states, 36 px controls
- [x] Overview: responsive KPI grid, admin demo tasks seeded, unread notifications trimmed to the 6 most recent,
      overdue tasks detected by timestamp
- [x] Opportunities: wider filters (no truncated selects), readable titles; relevance & sample labels kept
- [x] Bid pipeline: fixed-width columns in a keyboard-focusable horizontal scroll region; value (bid, award or
      latest estimate) and deadline countdown prominent; validated transitions unchanged
- [x] Estimates: summary strip (price, cost, profit, markup, gross margin, approval), category share bars,
      full-width line-item editor below 2xl
- [x] Projects: portfolio metrics (contract, budget, actual, pending COs, at-risk), budget meters, project health
      card (work complete vs budget spent vs schedule elapsed)
- [x] Automations: 30-day execution summary and status filter; Integrations: explicit live/sandbox/demo/
      not-connected/error states
- [x] Responsiveness: no page overflow at 375/768/1024/1280/1440/1920 (fixed grid `min-width`, header wrapping,
      absolutely positioned screen-reader labels escaping scroll regions); reduced-motion CSS

## Pre-release audit (2026-11-30)

Reviewed: authentication/RBAC, tenant isolation (all services and page queries), estimate and change-order math,
transactions and concurrency, jobs/outbox idempotency, OAuth state/PKCE and credential encryption, upload/download,
webhook signing and SSRF, public endpoints, secrets in tree and git history, deployment config, migrations
(`prisma migrate diff`: no drift), seed safety, docs and image licenses (all 8 match the Wikimedia metadata).

Defects fixed (each with a regression test in `tests/unit/release-audit.test.ts` or
`tests/integration/release-audit.test.ts`):

- [x] Production accepted the placeholder `AUTH_SECRET` / `ENCRYPTION_KEY` committed in `.env.example` /
      `.env.docker` → rejected when `NODE_ENV=production` and `APP_URL` is not localhost
- [x] Shared demo organizations (credentials on the login page) let any visitor change the shared password,
      remove members, enable real email, start OAuth connections or add webhook endpoints → refused in `isDemo` orgs
- [x] Rate limits used the left-most (client-controlled) `X-Forwarded-For` entry → right-most entry
- [x] pg-boss connection string removed `?schema=…` with a regex, corrupting URLs such as
      `?schema=public&sslmode=require` → parsed with `URL`
- [x] Estimate version comparison dropped lines sharing category, cost code and description → amounts grouped
- [x] Queued webhook retries were still sent after the endpoint was disabled → marked failed without sending

Noted, not changed (design trade-offs, documented in SECURITY.md): per-account login limit allows temporary
lockout of a known email; email/webhook delivery is at-least-once (receivers dedupe on `Idempotency-Key`);
deleting a document does not remove its stored objects; inviting an existing user's email adds that account
without an acceptance step.

## Remaining limitations / next steps

- Live verification of SAM.gov, Google and QuickBooks requires credentials (see INTEGRATIONS.md).
- No self-service password reset / SSO; users are provisioned by admins with temporary passwords.
- Kanban stage changes use a dialog (no drag-and-drop); scheduling is milestone-based (no CPM).
- Relevance ranking runs in application code over ≤2,000 filtered rows per query.
- Prisma prints a deprecation warning for `package.json#prisma` (seed config); migrate to `prisma.config.ts` when
  upgrading to Prisma 7.
