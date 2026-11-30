# Demo guide

Start the app (`docker compose --profile app up -d --build`, or the local steps in README) and sign in at
`/login` as **admin@summitridge.example** / **BidWorksDemo!2026**. All data is fictional; sample opportunities are
labeled "Sample data" and are not live SAM.gov records. Reset any time with `pnpm db:reset-demo`.

## What the seed contains

- Organization "Summit Ridge Civil Constructors" (fictional UEI `SRCDEMO00001`, CAGE `DEMO1`), 5 role-based users,
  plus a second tenant (`admin@coastal.example`) for isolation checks.
- 34 sample opportunities across NPS, FHWA, USAF, USCG, EPA, USDOT, FDOT and Miami-Dade County (3 with amendments).
- 21 bids in every stage, including 8 imported historical bids for 12 months of win/loss trends.
- Detailed estimates for asphalt paving, civil site work and federal facility maintenance (+ a revised version),
  35 cost codes and 3 templates.
- 6 projects: one active (costs, 4 change orders in different states, 6 submittals incl. overdue and
  revise-and-resubmit, risks), one in closeout (partially complete checklist, over budget threshold), four
  completed and published to the public portfolio.
- 8 subcontractors and 4 suppliers with certifications/insurance (some expiring), 3 quote requests (2 published
  with 5 portal quotations), compliance checklists for 3 bids, company credentials, 8 automation rules with
  execution history, notifications, captured emails, generated PDFs and a pending QuickBooks invoice draft.

## 90-second product demonstration script

| Time | Screen                                     | Say / do                                                                                                                                                                                                             |
| ---- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Public site `/`                            | "Summit Ridge is a (fictional) paving contractor. Their website, portfolio and subcontractor portal run on BidWorks — only projects an admin approved are shown." Click **Subcontractors** to show open scopes.      |
| 0:10 | `/login` → Overview                        | Sign in as admin. "One screen: active opportunities, bids due in 14 days, win rate, pipeline value, pending change orders and overdue submittals — all computed from records."                                       |
| 0:20 | Opportunities                              | Filter _State FL_, _NAICS 2373_, _due within 30 days_. Hover a relevance badge: "Every point is explained — NAICS, keywords, location, set-aside — and it never claims eligibility." Click **Pipeline** on a result. |
| 0:32 | Bid page                                   | Show the checklist, compliance checklist, quote requests and activity timeline. Click **Move stage**: "Transitions are validated — you can't submit without an approved estimate and a complete checklist."          |
| 0:42 | Estimates → _SR 5 M&R_                     | "Server-calculated pricing: overhead, contingency, tax, bonds, profit — markup and gross margin shown separately." Click **Compare to v1** to show line-level deltas.                                                |
| 0:52 | Subcontractors → Quote requests → striping | Side-by-side quote leveling with inclusions and exclusions.                                                                                                                                                          |
| 1:00 | Projects → P-2026-001 → Change orders      | Open CO #2 (under review) as finance: "Approval updates the revised contract value exactly once — even if two people click at the same time." Show **Budget & costs**.                                               |
| 1:12 | Project P-2026-002 → Closeout              | "Closeout can't complete until every required item has evidence." Click **Closeout report** to generate a PDF.                                                                                                       |
| 1:20 | Automations → Execution history            | "Deadline reminders, award follow-ups and budget alerts run as idempotent automations, with signed webhooks for Zapier or Make."                                                                                     |
| 1:27 | Analytics                                  | Funnel, win/loss trend, value by agency. "And it all exports to CSV." End.                                                                                                                                           |

## Other things to try

- **Import**: Settings → Data → upload a CSV (try invalid rows and duplicates; nothing is written until you
  commit).
- **Role boundaries**: sign in as `viewer@…` (read-only) or `estimator@…` (cannot approve estimates).
- **Tenant isolation**: sign in as `admin@coastal.example` — none of Summit Ridge's data is visible.
- **Email**: automation emails are captured by Mailpit at http://localhost:8025 — nothing leaves the machine.
- **Integrations**: connect the Google or QuickBooks _demo adapter_, then approve the pending invoice draft
  (creates a `DEMO-INV-…` id; nothing is sent to Intuit).
- **Public portal**: submit a quote at `/subcontractors`, keep the private receipt link, then compare it in the app.
