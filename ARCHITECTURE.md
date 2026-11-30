# Architecture

## Shape

BidWorks is a **modular monolith**: a single Next.js 16 App Router codebase and a single PostgreSQL database,
deployed as two processes from one image.

| Process | Entry                                 | Responsibilities                                                                                                                                                            |
| ------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | `pnpm start` (Next.js)                | Public site, subcontractor portal, internal app (RSC pages + server actions), API routes (health, files, exports, PDF preview, OAuth)                                       |
| Worker  | `pnpm worker` (`src/worker/index.ts`) | pg-boss consumers: automation events, email delivery, webhook delivery, document generation, SAM.gov sync, deadline scans, outbox sweeper. Graceful SIGTERM/SIGINT shutdown |

## Layers

```
src/app/(public)/*         public website + subcontractor portal (server components, explicit field selects)
src/app/app/*              internal application; each module has page.tsx (RSC) + actions.ts ("use server")
src/app/api/*              route handlers: health, files, exports, documents/preview, integrations OAuth
src/components/            UI primitives (shadcn-style), app shell, charts, forms
src/server/action.ts       runAction(): session → Zod validation → service call → safe error result
src/server/services/*      domain services — the ONLY place that reads/writes business data
src/server/<domain>/*      pure domain logic (estimating engine, state machines, normalization, metrics, …)
src/server/integrations/*  SAM.gov, Google, QuickBooks adapters (+ demo adapters)
src/server/automation/*    events, engine, webhooks, SSRF guard, scanner
src/server/jobs/queue.ts   pg-boss producer
src/lib/*                  env, db, money (decimal.js), crypto (AES-GCM), csv, logger, errors, validation
prisma/                    schema, migrations (incl. raw-SQL full-text index), seed
```

**Rule:** server actions and route handlers are thin. Every service takes a `Ctx { orgId, userId, role }`, calls
`assertCan(ctx, permission)` and scopes every query by `orgId` (child records are reached through an org-scoped
parent). Integration tests call services directly, so authorization and tenant isolation are tested without the UI.

## Key design decisions

1. **Money** — `NUMERIC(18,2)` (quantities/unit costs `NUMERIC(18,4)`), `decimal.js` with half-up rounding at each
   persisted step. Clients never submit totals: estimate totals are recomputed from stored lines on every save and
   immediately before approval. Markup (profit ÷ cost) and gross margin (profit ÷ price) are stored and shown
   separately.

2. **Estimate model** — direct cost (Σ qty × unit cost) → tax on taxable lines → overhead and contingency on direct
   cost → profit as markup on that subtotal → bonds/insurance on price-before-bonds. Documented in
   `src/server/estimating/engine.ts` and in the PDF summary.

3. **State machines** — bid stages (`src/server/bids/state-machine.ts`), submittals, project lifecycle and change
   orders are explicit transition tables. Transitions use compare-and-set (`updateMany where stage = from`) so
   concurrent moves cannot both win; every change writes history + activity + audit records.

4. **Exactly-once financial effects** — change-order approval locks the project row (`SELECT … FOR UPDATE`),
   claims the CO with `status IN (SUBMITTED, UNDER_REVIEW) AND appliedAt IS NULL`, increments totals atomically and
   inserts a budget line keyed by the CO (`changeOrderId UNIQUE`). Bid→project conversion locks the bid row and
   relies on `Project.bidId UNIQUE`. Both are covered by concurrency tests.

5. **Transactional outbox** — automation events, emails and webhook deliveries are rows (with dedupe keys) written
   in the same transaction as the business change. pg-boss is only the transport; `outbox-sweep` re-enqueues
   unprocessed rows every 2 minutes, so a failed enqueue never loses work. `AutomationExecution` is unique on
   `(ruleId, eventId)` and every action carries a deterministic idempotency key (task/email/notification dedupe
   keys, webhook `Idempotency-Key`), so retries never duplicate side effects.

6. **Time-based triggers** — `scanDeadlines` (hourly) derives events for bid deadlines (7/3/1 days), milestones
   (7/1), overdue submittals, expiring certifications/insurance (60/30/7) and budget thresholds, each with a
   window-specific dedupe key.

7. **Opportunity ingestion** — providers normalize to one `NormalizedOpportunity` shape; `upsertOpportunities`
   dedupes on `(orgId, source, externalId)`, detects amendments via a content hash and records field-level diffs in
   `OpportunityRevision`. Full-text search uses a GIN expression index; relevance is computed in code so every
   point is explainable.

8. **Public data boundary** — the public site reads only through `src/server/public.ts` and quote-portal functions,
   which select explicit allow-listed fields (`publicTitle`, `publicSummary`, …). Internal projects are invisible
   unless an admin publishes them with approved copy.

9. **Documents** — immutable `DocumentVersion` rows point to S3 keys (`org/<orgId>/documents/<docId>/v<n>/…`).
   Downloads go through `/api/files/[versionId]`, which checks org scope, audits, then redirects to a 5-minute
   signed URL. Generated PDFs are built from a data-driven `DocModel` rendered by one React-PDF layout; template
   config controls branding and section toggles; regeneration adds a version.

10. **Rendering** — internal pages are dynamic server components reading the session (membership and role re-read
    from the DB on every request). Public pages are rendered per request so builds never need a database.

## Data model (high level)

Organization ─┬─ Membership ─ User
├─ Opportunity ─ OpportunityRevision, Bookmark · OpportunitySyncRun · ProviderConfig · SavedSearch
├─ Bid ─ BidStageHistory, BidNote, BidChecklistItem, BidCompetitor, Task, Estimate, QuoteRequest, ComplianceChecklist
├─ Estimate ─ EstimateVersion ─ EstimateLineItem · CostCode · EstimateTemplate(Item)
├─ Company (agency/client/sub/supplier) ─ Contact, Certification, InsurancePolicy, SubcontractorQuote
├─ Project ─ BudgetLine, ProjectCost, Milestone, ProjectRisk, Submittal(Revision/Event), ChangeOrder(Revision), CloseoutChecklist(Item)
├─ Document ─ DocumentVersion · DocumentTemplate · ChecklistTemplate
├─ AutomationRule · AutomationEvent · AutomationExecution · WebhookEndpoint · WebhookDelivery · EmailOutbox · Notification
├─ IntegrationConnection · OAuthState · AccountingMapping · AccountingSyncRequest · IntegrationSyncLog
└─ ImportJob · AuditLog · Activity · ContactSubmission
RateLimitBucket (global)

## Background jobs

| Queue                | Producer                       | Notes                                        |
| -------------------- | ------------------------------ | -------------------------------------------- |
| `automation-process` | event recording                | runs matching rules                          |
| `email-send`         | `queueEmail`                   | SINK → Mailpit / CAPTURED; SMTP; Gmail       |
| `webhook-deliver`    | automation webhook action      | DNS-pinned HTTPS POST, retry 1m/5m/30m/2h/6h |
| `opportunity-sync`   | cron (`SYNC_CRON`) or manual   | per org with enabled SAM.gov config          |
| `scan-deadlines`     | cron hourly                    | reminder events                              |
| `outbox-sweep`       | cron every 2 min               | re-enqueues stuck rows                       |
| `document-generate`  | available for async generation |                                              |

pg-boss queues use retry limit 5 with exponential backoff; failures are logged with job id and remain visible in
pg-boss tables; domain-level failures are visible in the UI (sync history, execution history, delivery log, outbox).
