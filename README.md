# BidWorks

**Construction operations and government contracting platform for civil and asphalt paving contractors.**

BidWorks helps a public-works contractor find the right federal, state and local opportunities, decide quickly
whether to bid, price the work with a real estimating engine, and run awarded jobs through submittals, change
orders and closeout — with a public website and subcontractor bid portal on the same data.

> The demo ships with a **fictional** company, "Summit Ridge Civil Constructors". All people, projects,
> credentials, identifiers (UEI/CAGE) and opportunities in the demo are illustrative. BidWorks is not
> commissioned, endorsed or used by GC Works or any agency named in sample data.

---

## The business problem

Public-sector paving and civil contractors win work through solicitations scattered across SAM.gov, state DOT
systems, county portals and email. The typical estimating office:

- re-keys solicitations into spreadsheets and misses deadlines and amendments;
- prices bids in disconnected workbooks where markup and margin get confused;
- tracks bid/no-bid decisions, checklists, bonds and certifications by memory;
- loses the thread between the winning estimate and the project budget;
- handles change orders and submittals in email, risking double-counted contract values;
- rebuilds capability statements and past-performance write-ups by hand for each pursuit.

## Product overview

| Area                  | What BidWorks does                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bid & estimating**  | SAM.gov sync + CSV import for BidNet/state/local portals, explainable relevance, Kanban/table pipeline with validated stages, decimal-accurate estimating with versions, approvals, revision compare and sub-quote leveling           |
| **Operations**        | Transactional bid→project conversion, budget vs actual, milestones, risks, submittal register, exactly-once change-order application, configurable closeout, compliance checklists                                                    |
| **Digital presence**  | Public marketing site (SEO, Open Graph, JSON-LD, sitemap) driven by explicitly approved portfolio fields, plus a public subcontractor bid portal                                                                                      |
| **Data & automation** | CSV import/export with preview, mapping, validation and duplicate detection; event-driven automations (notify, email, task, signed webhook, PDF generation); Google Workspace and QuickBooks Online integrations; executive analytics |

### Feature list

- **Auth & orgs** — Auth.js credentials login, organization-scoped data, Admin/Estimator/PM/Finance/Viewer roles
  enforced in server-side services, team management, notification preferences, audit log, DB-backed rate limiting.
- **Opportunity discovery** — official SAM.gov Get Opportunities API v2 provider (incremental windows, pagination,
  retries with exponential backoff + `Retry-After`, dedupe by source/external id, amendment history, sync history,
  manual and scheduled runs, failure notifications); import-only providers for BidNet/state/local portals; full-text
  search, agency/location/NAICS/set-aside/deadline filters, saved searches with alerts, bookmarks; explainable
  relevance score that explicitly does not determine eligibility.
- **Bid pipeline** — 10 stages, Kanban + table, owners, bid/no-bid decisions with reasons, notes, activity
  timeline, tasks, submission checklist, documents, bid values, expected margin, win/loss reasons, competitors,
  stage history, calendar, deadline reminders. Submission requires an approved estimate and a complete checklist.
- **Estimating** — line items with quantities/units/unit costs, cost-code library, templates, versions, revision
  comparison, subcontractor quote comparison, cost breakdown chart, overhead/contingency/tax/bonds/profit with
  **markup vs gross margin shown separately**, approval workflow, PDF and CSV export. All totals are recomputed on
  the server with `decimal.js` and stored as `NUMERIC`.
- **CRM** — agencies, commercial clients, contacts, subcontractors, suppliers, contact history, certifications,
  insurance with expiration tracking, trades, related bids/projects, documents, website inquiries.
- **Projects** — idempotent conversion carrying client, contract value, approved-estimate budget, documents, bid
  reference and team; six-stage lifecycle; schedule with timeline; budget vs actual; cost ledger; progress; risks
  and issues; activity timeline; publish-to-website controls.
- **Submittals** — register, spec sections, responsible party, due dates, revisions with files, review outcomes
  (approved / as noted / revise & resubmit / rejected) and full status history.
- **Change orders** — idempotent requests, revisions, approval workflow, separate contract vs budget impact,
  schedule impact; approval applies to project financials exactly once (row lock + compare-and-set + unique key).
- **Closeout** — configurable templates, responsible parties, deadlines, evidence, completion gate.
- **Documents** — S3-compatible storage, versioning, categories, type/magic-byte validation, size limits,
  org-scoped signed URLs, audited downloads; React-PDF generation of 9 document types with template config,
  preview and versioning; optional copy to Google Drive.
- **Compliance** — editable federal/state/local example templates; per-solicitation checklists with required
  documents, certifications, insurance, bonding, registrations, submission steps, owners, deadlines, evidence and
  a human verification attestation.
- **Analytics** — 14 KPIs and 7 charts computed from records with documented formulas, date filters, CSV export.
- **Automations** — 9 triggers, 5 action types, conditions, enable/disable, execution history, idempotent
  execution, manual retry, safe test runs, HMAC-signed webhooks with timestamps, retry policy and SSRF protection.
- **Data management** — CSV import for 8 entities (preview, mapping, normalization, row-level errors, duplicate
  detection, history, transactional writes) and CSV export with formula-injection escaping.
- **Public site & portal** — home, about, two service pages, federal contracting, portfolio + project pages,
  capabilities, contact (validation, honeypot, timing check, rate limiting), subcontractor portal with uploads,
  private receipts and withdrawal.

### Design & accessibility

- **Design** — the public site uses an editorial industrial style (deep navy, warm white, charcoal, restrained
  orange) with locally stored, optimized WebP photography from Wikimedia Commons under Creative Commons licenses,
  credited on `/credits` and in [IMAGE-CREDITS.md](IMAGE-CREDITS.md) and always labeled as representative. The
  internal app uses grouped navigation, responsive KPI grids, status badges with indicators, horizontally
  scrollable tables/boards, skeleton loading states, reduced-motion support and visible keyboard focus.

## Architecture

A **modular monolith**: one Next.js 16 App Router application (public site + internal app + API routes + server
actions) and one **worker process** sharing the same domain services and PostgreSQL database. Background work uses
a transactional outbox (events, emails, webhook deliveries are rows) delivered by pg-boss, with a sweeper that
re-enqueues anything missed. See [ARCHITECTURE.md](ARCHITECTURE.md).

```
Browser ──► Next.js (RSC pages, server actions, route handlers)
              │  src/server/services/*  ← all authorization + tenant scoping happens here
              ├──► PostgreSQL (Prisma)  ◄── pg-boss queues ──► Worker (src/worker)
              ├──► S3-compatible storage (SeaweedFS locally)
              └──► SAM.gov · Google · Intuit · webhooks (worker / explicit admin actions)
```

## Technology stack

Next.js 16.4 (App Router) · React 19.3 · TypeScript 5.9 (strict) · Node.js 24 · PostgreSQL 16 · Prisma 6.19 ·
Auth.js v5 · Tailwind CSS 4 · shadcn/ui-style components on Radix · Zod 4 · Recharts 3 · pg-boss 12 ·
AWS SDK v3 (S3) · @react-pdf/renderer 4 · decimal.js · Vitest 5 · Playwright 1.65 · Docker / Compose · GitHub
Actions · pnpm 10.

## Setup (local development)

Prerequisites: Node.js ≥ 22 (24 recommended), pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install                                   # installs deps, generates Prisma client
cp .env.example .env                           # defaults work with docker compose below
docker compose up -d postgres s3 mailpit       # Postgres :5434, S3 (SeaweedFS) :8333, Mailpit :8025
pnpm db:migrate                                # apply migrations
pnpm db:seed                                   # fictional demo company (re-runnable)
pnpm dev                                       # http://localhost:3000  (internal app at /app)
pnpm worker                                    # in a second terminal: background jobs
```

Full stack in containers (web + worker + migrate/seed + infra):

```bash
docker compose --profile app up -d --build     # http://localhost:3000, Mailpit http://localhost:8025
```

Reset the demo data at any time (only `isDemo` organizations are touched): `pnpm db:reset-demo`.

## Demo credentials

Password for every demo account: **`BidWorksDemo!2026`**

| Email                         | Role                                      |
| ----------------------------- | ----------------------------------------- |
| admin@summitridge.example     | Admin                                     |
| estimator@summitridge.example | Estimator                                 |
| pm@summitridge.example        | Project manager                           |
| finance@summitridge.example   | Finance                                   |
| viewer@summitridge.example    | Viewer                                    |
| admin@coastal.example         | Admin of a second tenant (isolation demo) |

A 90-second walkthrough is in [DEMO.md](DEMO.md).

## Environment variables

See [.env.example](.env.example) for the annotated list. Essentials:

| Variable                                                             | Purpose                                                                                                           |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                       | PostgreSQL connection                                                                                             |
| `AUTH_SECRET`                                                        | Auth.js session signing secret                                                                                    |
| `ENCRYPTION_KEY`                                                     | 32-byte base64 key for AES-256-GCM encryption of OAuth tokens, API keys, webhook secrets (required in production) |
| `APP_URL`                                                            | Public base URL (OAuth redirect URIs, sitemap, links)                                                             |
| `S3_*`                                                               | S3-compatible storage; `S3_PUBLIC_ENDPOINT` when browsers reach storage on a different host                       |
| `EMAIL_SINK_SMTP_URL`                                                | Local email sink (Mailpit). All mail is captured here unless an admin opts into SMTP/Gmail                        |
| `SAM_API_KEY`                                                        | Optional server-wide SAM.gov key (orgs can store their own, encrypted)                                            |
| `GOOGLE_CLIENT_ID/SECRET`, `QBO_CLIENT_ID/SECRET`, `QBO_ENVIRONMENT` | Optional OAuth apps                                                                                               |
| `SYNC_CRON`                                                          | Worker schedule for SAM.gov sync                                                                                  |
| `PUBLIC_ORG_SLUG`                                                    | Organization powering the public website                                                                          |

## Testing

```bash
pnpm format:check && pnpm lint && pnpm typecheck
pnpm test                 # unit tests (Vitest)
pnpm test:integration     # integration tests against an isolated *_test database (auto-created + migrated)
pnpm build && pnpm test:e2e   # Playwright against the production build and a re-seeded *_e2e database
```

Latest local results (2026-11-30): 67 unit tests, 40 integration tests and 11 Playwright tests (covering the 12 required
business flows, authorization boundaries and a mobile viewport) — all passing. See IMPLEMENTATION.md for details.

## Deployment

Docker image (`Dockerfile`) runs as web (`pnpm start`), worker (`pnpm worker`) or migrate/seed. A Render
Blueprint (`render.yaml`) provisions Postgres, the web service (with `prisma migrate deploy` as pre-deploy) and the
worker. Details, including object-storage options and production hardening, in [DEPLOYMENT.md](DEPLOYMENT.md).

## Integration status

| Integration                               | Implementation                                                                               | Verified against the real service?                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| SAM.gov Opportunities API v2              | Real client per official docs; fixture-tested                                                | **No** — no API key available in this environment             |
| BidNet / state / local portals            | Import-only (CSV/manual), labeled as such                                                    | n/a (no authorized API)                                       |
| Google Workspace (Gmail send, Drive file) | Real OAuth 2.0 + PKCE, token refresh, revoke; demo adapter                                   | **No** — no OAuth client available                            |
| QuickBooks Online                         | Real OAuth 2.0, sandbox/production, invoice + purchase APIs with approval gate; demo adapter | **No** — no Intuit app available                              |
| Zapier / Make                             | Generic signed webhooks (no marketplace app)                                                 | Webhook signing/delivery verified with a local test transport |
| Email                                     | Local Mailpit sink (verified), SMTP and Gmail opt-in                                         | Sink delivery verified locally                                |

Details and setup steps: [INTEGRATIONS.md](INTEGRATIONS.md).

## Known limitations

- External integrations above are implemented against official documentation but were not exercised against live
  services (no credentials). SAM.gov daily request limits depend on the key's role.
- MinIO no longer publishes public Docker images; local S3 uses SeaweedFS. Any S3-compatible store works.
- Search relevance ranking is computed in application code over up to 2,000 filtered rows per query — adequate for
  a contractor's opportunity volume, not a general search engine.
- Users are provisioned by admins (temporary password); there is no self-service password reset or SSO yet.
- In shared demo organizations (published sign-in details) password changes, team management, external email,
  live/sandbox OAuth connections and webhook endpoints are disabled; see [SECURITY.md](SECURITY.md).
- Scheduling is milestone-based (with a timeline view), not a CPM/Gantt engine.
- Drag-and-drop on the Kanban board is not implemented; stage moves use a validated dialog on each card.
- CI is defined in `.github/workflows/ci.yml` but has not been run on GitHub from this environment.
