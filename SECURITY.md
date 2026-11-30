# Security

## Authentication & sessions

- Auth.js v5 credentials provider, bcrypt password hashes, JWT session cookie (HttpOnly, SameSite=Lax, `Secure`
  automatically on HTTPS), 10-hour lifetime.
- Login attempts are rate-limited per email (10 / 15 min) in a Postgres-backed limiter that works across instances.
- Failed logins return a generic message; a bcrypt comparison always runs to reduce user-enumeration timing.
- Membership and role are re-read from the database on every request; removing a member or changing a role takes
  effect immediately.

## Authorization & tenant isolation

- Permission matrix in `src/server/auth/rbac.ts`; every service calls `assertCan(ctx, permission)` on the server.
  The UI hides controls with the same matrix but is never relied on.
- Every query is scoped by `orgId`; child records (checklist items, versions, milestones…) are reached through an
  org-scoped parent; cross-tenant ids return **Not found** (no existence oracle). Linking records (client on a bid,
  document links, evidence documents) validates that every referenced id belongs to the caller's organization.
- Covered by `tests/integration/authorization.test.ts` and `tests/e2e/authorization.spec.ts`.

## Input validation & output safety

- Zod validation for every server action, route handler and import row; money/quantity/percent parsers are strict.
- Prisma parameterizes all SQL; the two raw queries (full-text search, rate limiter) use tagged templates.
- Errors are converted to safe messages (`toSafeError`); internal errors are logged, never returned.
- CSV export escapes values beginning with `= + - @` (formula injection). Email headers strip CR/LF.

## CSRF

- Server actions are POST-only and Next.js verifies the `Origin` header against the host; session cookies are
  `SameSite=Lax`. Route handlers that change state are not exposed (mutations go through server actions); OAuth
  callbacks are protected by single-use, expiring, hashed `state` values bound to org + user, plus PKCE for Google.

## HTTP headers

`next.config.ts` sets CSP (`default-src 'self'`, `frame-ancestors 'none'`, no remote scripts), HSTS,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`;
`X-Powered-By` is disabled. Receipt pages use `Referrer-Policy: no-referrer` and `noindex`.

## Secrets

- OAuth tokens, SAM.gov API keys and webhook signing secrets are encrypted with AES-256-GCM (`ENCRYPTION_KEY`,
  required in production) and are never sent back to the browser (keys are shown masked; webhook secrets are shown
  once at creation/rotation).
- The logger redacts password/token/secret/authorization fields; URLs with `api_key`/`token`/`code` are redacted;
  SAM.gov error messages are scrubbed of the key.
- No production secrets exist in the repository; `.env.example` and `.env.docker` contain clearly marked
  development-only values. Tests use generated fixtures.
- With `NODE_ENV=production` and a non-localhost `APP_URL`, the app refuses to start its server-side services if
  `AUTH_SECRET` or `ENCRYPTION_KEY` is missing or equal to one of those published placeholder values
  (`assertProductionSecrets` in `src/lib/env.ts`).

## File uploads

- Extension allow-list + magic-byte sniffing (PDF, PNG, JPEG, Office OOXML, DWG, CSV/TXT), configurable size limit
  (`MAX_UPLOAD_MB`, 15 MB on the public portal), filename sanitization, SHA-256 recorded per version.
- Objects are private; downloads require an authorized, audited request that redirects to a 5-minute signed URL
  with `Content-Disposition: attachment`.

## Webhooks & SSRF

- Outbound webhooks are signed: `BidWorks-Signature: t=<unix>,v1=HMAC_SHA256(secret, "t.body")`; receivers should
  verify in constant time and reject timestamps older than 5 minutes (`verifySignature` is provided).
- Destinations must be HTTPS on ports 443/80/8443/8080, without credentials, and must not be localhost, `.local`,
  `.internal`, single-label hosts, or private/reserved IPv4/IPv6 ranges (incl. metadata 169.254.169.254, CGNAT,
  ULA, link-local, IPv4-mapped IPv6). The hostname is resolved and **every** address checked, and the connection is
  pinned to the validated address (prevents DNS rebinding). Redirects are not followed; 10-second timeout; response
  bodies truncated. `WEBHOOK_ALLOW_PRIVATE=true` exists for local development only.

## Public endpoints

- Contact form: Zod validation, honeypot field, minimum completion time, IP-hash rate limit (5/hour).
- Subcontractor portal: published scopes only (never solicitation files), per-IP rate limit (10/hour), duplicate
  detection, upload validation, private receipt via unguessable token stored only as a SHA-256 hash.
- Client IPs for rate limits and audit come from the right-most `X-Forwarded-For` entry (the one appended by the
  proxy in front of the app; left-most entries are client-controlled). Deploy behind exactly one trusted proxy
  (Render, a load balancer or nginx); if you add more hops, adjust `src/lib/client-ip.ts`.
- Login attempts are limited per email (10 per 15 minutes). This also means a third party can temporarily lock a
  known account; for a public demo, the demo reset clears the limiter.

## Shared demo organizations

Organizations flagged `isDemo` use sign-in details that are shown on the login page (`SHOW_DEMO_CREDENTIALS`).
To stop one visitor from locking out others or using the server for outbound traffic, these actions are refused
in demo organizations (`src/server/demo.ts`): changing a password, inviting/removing members or changing roles,
enabling SMTP/Gmail delivery, starting live or sandbox OAuth connections, and adding webhook endpoints. Demo
integration adapters, the local email sink and all business workflows remain available.

## Outbound communication safety

- Email defaults to a local sink. SMTP or Gmail delivery requires an admin to opt in and confirm authorization.
  Automation test runs always use the sink. Seed data uses `.example` domains.
- QuickBooks writes require an explicit approval by Finance/Admin per request; the approval dialog states whether
  the target is the demo adapter, sandbox or production; requests are idempotent (`requestid`).

## Known trade-offs

- Email and webhook delivery are at-least-once; webhook receivers should dedupe on `Idempotency-Key`.
- Deleting a document removes its records but not the stored objects (retained in the private bucket).
- Inviting an email that already has a BidWorks account adds that account without an acceptance step.

## Audit

`AuditLog` records security-relevant and data-changing events (logins excluded; downloads, exports, approvals,
integration changes, role changes included) with actor, entity, metadata and IP. Admins can review it in Settings.

## Reporting

Report vulnerabilities privately to the maintainers; do not open public issues for security problems.
