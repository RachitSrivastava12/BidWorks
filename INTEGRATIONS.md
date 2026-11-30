# Integrations

Every integration has a real implementation against the provider's official API **and** a clearly labeled
offline mode so the demo works without paid credentials. Nothing in this repository was verified against the live
services (no credentials were available); fixture/fake-transport tests cover request construction, error handling,
retries and idempotency.

## SAM.gov — Get Opportunities Public API v2

- Docs: https://open.gsa.gov/api/get-opportunities-public-api/ (verified before implementation).
- Endpoint: `https://api.sam.gov/opportunities/v2/search` (override with `SAM_API_BASE_URL`, e.g. the alpha host).
- Requests: `api_key`, `postedFrom`/`postedTo` in `MM/dd/yyyy` (≤ 1 year apart), `limit` ≤ 1000, `offset`,
  repeated `ptype` (o, k, p, r), `ncode` per configured NAICS code.
- Response handling: `totalRecords`, `opportunitiesData[]`; tolerant of nulls, `"null"` strings, `active: "Yes"/"No"`,
  `subTier`/`subtier`, `responseDeadLine`/`reponseDeadLine`, `placeOfPerformance` objects; `description` is a URL
  that requires the API key, so BidWorks stores it as `descriptionUrl` and links to the official notice.
- Reliability: 45 s timeout, retries on network errors / 429 / 5xx with exponential backoff + jitter and
  `Retry-After`; 404 ("No Data found") = empty page; other 4xx fail fast. API key scrubbed from errors and logs.
- Sync: incremental window from the last successful run (1-day overlap, max 364 days), dedupe by
  `(org, source, noticeId)`, amendments recorded as revisions, history in **Opportunities → Sources & sync**,
  admin notification on failure, concurrent-run guard.
- Configure: an admin pastes the key under **Integrations → SAM.gov** (stored encrypted) and enables scheduled sync,
  or set `SAM_API_KEY` server-wide. Manual sync requires the worker to be running.
- Rate limits: SAM.gov limits daily requests by account role (non-federal accounts get far fewer). One request is
  made per NAICS code per page.

## BidNet, state and local portals

No authorized API is used. These providers are **import-only**: export results from the portal to CSV and import
under **Settings → Data → Opportunities** (choose the source), or add a single solicitation manually. BidWorks never
scrapes authenticated portals or bypasses paywalls.

## Google Workspace (Gmail + Drive)

- OAuth 2.0 authorization-code flow with PKCE (S256), `access_type=offline`, single-use 10-minute `state` bound to
  org + user, tokens encrypted at rest, automatic refresh, revoke on disconnect.
- Scopes (least privilege): `openid`, `email`, `gmail.send` (send only — no mailbox read access) and `drive.file`
  (only files BidWorks creates).
- Uses: optional Gmail delivery for notification email (admin must select it and confirm authorization); "Copy to
  Drive" on any stored document (records a new version linking to the Drive file).
- Setup: create an OAuth client (Web application) in Google Cloud Console, add redirect URI
  `${APP_URL}/api/integrations/google/callback`, enable Gmail API and Drive API, set `GOOGLE_CLIENT_ID` /
  `GOOGLE_CLIENT_SECRET`, then **Integrations → Connect Google account**.
- Demo adapter: "Use demo adapter" marks the connection DEMO; Gmail/Drive calls are refused with a clear message
  and email stays in the local sink.

## QuickBooks Online

- OAuth 2.0 (`com.intuit.quickbooks.accounting`), `realmId` captured on callback, tokens encrypted, refresh via
  Basic-auth token endpoint, revoke on disconnect.
- API base: sandbox `https://sandbox-quickbooks.api.intuit.com`, production `https://quickbooks.api.intuit.com`
  (production only when `QBO_ENVIRONMENT=production`), `minorversion=75`.
- Customer mapping: BidWorks client → QBO customer by `DisplayName` (found or created) stored in
  `AccountingMapping`.
- Invoice drafts: QBO has no draft invoices, so drafts live in BidWorks as `AccountingSyncRequest`
  (PENDING_APPROVAL). A Finance/Admin user must approve each one; approval creates the invoice with a deterministic
  `requestid` (idempotent on retry). Failures are recorded with Intuit's fault message and can be retried.
- Expenses: read-only import of `Purchase` lines whose `CustomerRef` is the mapped customer into project costs,
  deduplicated by `qbo:purchase:<id>:<line>`.
- Setup: create an app in the Intuit Developer portal, add redirect URI
  `${APP_URL}/api/integrations/quickbooks/callback`, set `QBO_CLIENT_ID`/`QBO_CLIENT_SECRET`/`QBO_ENVIRONMENT`.
- Demo adapter: returns `DEMO-…` identifiers, never contacts Intuit, labeled "Demo adapter (not live)".

## Email

- Default transport `SINK`: messages are captured in the outbox and delivered to Mailpit when `EMAIL_SINK_SMTP_URL`
  is set (http://localhost:8025 locally). Status `CAPTURED` means "not sent externally".
- `SMTP` (requires `SMTP_URL`) and `GMAIL` are opt-in per organization by an admin with an explicit confirmation.

## Webhooks (Zapier, Make, custom)

BidWorks has **no** Zapier or Make marketplace app. Use generic webhooks: Zapier "Webhooks by Zapier → Catch Hook"
or Make "Custom webhook". Add the URL under **Automations → Webhooks** (the signing secret is shown once), then add
a "Deliver webhook" action to a rule.

Payload:

```json
{
  "id": "<delivery id>",
  "type": "bidworks.bid_awarded",
  "createdAt": "…",
  "data": {
    "title": "…",
    "test": false,
    "rule": { "id": "…", "name": "…" },
    "entity": { "type": "Bid", "id": "…" }
  }
}
```

Headers: `BidWorks-Signature: t=<unix>,v1=<hex>`, `BidWorks-Event`, `BidWorks-Delivery`, `Idempotency-Key`.
Verify: `HMAC_SHA256(secret, t + "." + rawBody)` equals `v1` (constant-time) and `|now − t| ≤ 300 s`.
