/**
 * BidWorks demo seed. Builds a coherent FICTIONAL contractor ("Summit Ridge Civil Constructors")
 * through the real domain services so estimates, budgets and change-order financials are
 * computed exactly as in production. Re-runnable: existing demo organizations are removed first.
 *
 * Determinism: record structure, names and amounts are fixed (seeded PRNG); dates are relative
 * to the time of seeding so deadlines in the demo are always upcoming.
 */
process.env.BIDWORKS_DISABLE_QUEUE = "1";
import bcrypt from "bcryptjs";
import type { BidStage, Prisma, Role } from "@prisma/client";
import { db } from "../src/lib/db";
import { logger } from "../src/lib/logger";
import type { Ctx } from "../src/server/context";
import { upsertOpportunities } from "../src/server/opportunities/sync";
import { addOpportunityToPipeline } from "../src/server/services/opportunities";
import {
  addCompetitor,
  addBidNote,
  createTask,
  recordBidDecision,
  transitionBid,
} from "../src/server/services/bids";
import {
  createEstimate,
  createRevision,
  decideEstimate,
  saveLineItems,
  saveVersionAsTemplate,
  submitForApproval,
  updateRates,
} from "../src/server/services/estimates";
import {
  addMilestone,
  addProjectCost,
  addRisk,
  changeProjectStatus,
  convertBidToProject,
  publishProject,
  updateProject,
} from "../src/server/services/projects";
import {
  approveChangeOrder,
  createChangeOrder,
  rejectChangeOrder,
  startChangeOrderReview,
  submitChangeOrder,
} from "../src/server/services/change-orders";
import {
  createSubmittal,
  reviewSubmittal,
  startSubmittalReview,
  submitSubmittal,
} from "../src/server/services/submittals";
import { updateCloseoutItem } from "../src/server/services/closeout";
import { createChecklistFromTemplate, updateComplianceItem } from "../src/server/services/compliance";
import {
  createQuoteRequest,
  setQuoteRequestPublished,
  submitPortalQuote,
  setQuoteStatus,
} from "../src/server/services/quotes";
import { requestInvoiceDraft } from "../src/server/integrations/quickbooks";
import { processEvent } from "../src/server/automation/engine";
import { scanDeadlines } from "../src/server/automation/scanner";
import { deliverEmail } from "../src/server/email/service";
import { generateDocument } from "../src/server/documents/generate";
import { ensureBucket } from "../src/server/storage/s3";
import { DEFAULT_CLOSEOUT_ITEMS, DEFAULT_COMPLIANCE_TEMPLATES } from "../src/server/compliance/logic";
import { recordActivity } from "../src/server/audit";
import type { NormalizedOpportunity } from "../src/server/opportunities/types";
import { classifySolicitation } from "../src/server/opportunities/normalize";
import {
  AGENCIES,
  COST_CODES,
  DEMO_DOMAIN,
  DEMO_PASSWORD,
  ESTIMATES,
  OPP_TEMPLATES,
  SUBCONTRACTORS,
  SUPPLIERS,
} from "./seed-data";

const NOW = new Date();
const day = (n: number, hour = 14) => {
  const d = new Date(NOW.getTime() + n * 86_400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
};

// mulberry32 — deterministic pseudo-random numbers
let seed = 20260301;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)]!;

async function resetDemoData() {
  const demoOrgs = await db.organization.findMany({ where: { isDemo: true }, select: { id: true } });
  if (demoOrgs.length) await db.organization.deleteMany({ where: { id: { in: demoOrgs.map((o) => o.id) } } });
  await db.user.deleteMany({
    where: { OR: [{ email: { endsWith: `@${DEMO_DOMAIN}` } }, { email: { endsWith: "@coastal.example" } }] },
  });
  await db.rateLimitBucket.deleteMany({});
}

async function createUsers(orgId: string, people: [string, string, Role, string][]) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const out: Record<string, string> = {};
  for (const [email, name, role, title] of people) {
    const u = await db.user.create({ data: { email, name, passwordHash: hash } });
    await db.membership.create({ data: { orgId, userId: u.id, role, title } });
    out[role] = u.id;
  }
  return out;
}

async function moveTo(
  ctx: Ctx,
  bidId: string,
  path: BidStage[],
  opts: { award?: string; reason?: string } = {},
) {
  for (const stage of path) {
    if (stage === "SUBMITTED")
      await db.bidChecklistItem.updateMany({
        where: { bidId },
        data: { completedAt: new Date(), completedById: ctx.userId },
      });
    await transitionBid(ctx, bidId, stage, {
      reason:
        stage === "LOST" || stage === "NO_BID" || stage === "CANCELLED"
          ? (opts.reason ?? "See notes")
          : stage === "AWARDED"
            ? (opts.reason ?? "Low responsive, responsible bidder")
            : undefined,
      awardAmount: stage === "AWARDED" ? opts.award : undefined,
    });
  }
}

async function buildEstimate(
  ctx: Ctx,
  approver: Ctx,
  specKey: string,
  bidId: string,
  opts: { approve?: boolean; submit?: boolean; scale?: number; name?: string } = {},
) {
  const spec = ESTIMATES.find((e) => e.key === specKey)!;
  const codes = await db.costCode.findMany({ where: { orgId: ctx.orgId } });
  const byCode = new Map(codes.map((c) => [c.code, c]));
  const est = await createEstimate(ctx, {
    name: opts.name ?? spec.name,
    bidId,
    serviceLine: spec.serviceLine,
  });
  const version = est.versions[0]!;
  const scale = opts.scale ?? 1;
  await saveLineItems(
    ctx,
    version.id,
    spec.lines.map(([code, description, qty, taxable, override]) => {
      const cc = byCode.get(code)!;
      const q = (Number(qty) * scale).toFixed(cc.defaultUnit === "LS" || cc.defaultUnit === "EA" ? 0 : 2);
      return {
        costCodeId: cc.id,
        category: cc.category,
        description,
        quantity: Number(q) === 0 ? "1" : q,
        unit: cc.defaultUnit,
        unitCost: override ?? cc.defaultUnitCost.toString(),
        taxable: Boolean(taxable),
      };
    }),
  );
  await updateRates(ctx, version.id, spec.rates);
  if (opts.submit || opts.approve) await submitForApproval(ctx, version.id);
  if (opts.approve) await decideEstimate(approver, version.id, "APPROVE");
  return { estimateId: est.id, versionId: version.id };
}

async function main() {
  const t0 = Date.now();
  await resetDemoData();

  // ── Organization ────────────────────────────────────────────────────────────
  const org = await db.organization.create({
    data: {
      name: "Summit Ridge Civil Constructors",
      legalName: "Summit Ridge Civil Constructors, LLC (fictional demo company)",
      slug: "summit-ridge",
      isDemo: true,
      uei: "SRCDEMO00001",
      cageCode: "DEMO1",
      naicsCodes: ["237310", "238910", "237110", "236220", "238990"],
      pscCodes: ["Z2LB", "Y1LB", "Z2PZ", "Y1PZ", "Y1JZ"],
      keywords: [
        "asphalt",
        "paving",
        "resurfacing",
        "milling",
        "overlay",
        "parking",
        "sitework",
        "drainage",
        "striping",
        "roadway",
        "crack seal",
      ],
      serviceStates: ["FL", "GA", "AL", "SC"],
      socioEconomicStatuses: ["SMALL_BUSINESS"],
      overview:
        "Summit Ridge Civil Constructors is a FICTIONAL demonstration company used to showcase BidWorks. In the demo it is portrayed as a South Florida civil contractor self-performing asphalt milling and paving, site development, drainage and pavement maintenance for public owners.",
      coreCompetencies: [
        "Asphalt milling, paving & resurfacing",
        "Parking lot rehabilitation and ADA upgrades",
        "Site development, grading & storm drainage",
        "Pavement maintenance: crack sealing, patching, striping",
        "Maintenance of traffic on active federal and state facilities",
      ],
      differentiators: [
        "Self-performed paving crews and equipment fleet (demo)",
        "Experience working inside secured and visitor-facing federal sites (illustrative)",
        "In-house QC program with density and mix testing coordination",
        "Single point of accountability from mobilization through closeout",
      ],
      phone: "(305) 555-0142",
      email: "info@summitridge.example",
      website: "https://summitridge.example",
      addressLine1: "1200 Example Industrial Blvd",
      city: "Homestead",
      state: "FL",
      postalCode: "33030",
      bidNotificationEmail: "bids@summitridge.example",
      emailDeliveryMode: "SINK",
    },
  });
  const users = await createUsers(org.id, [
    [`admin@${DEMO_DOMAIN}`, "Alex Moreno", "ADMIN", "President"],
    [`estimator@${DEMO_DOMAIN}`, "Jordan Reyes", "ESTIMATOR", "Chief Estimator"],
    [`pm@${DEMO_DOMAIN}`, "Taylor Brooks", "PROJECT_MANAGER", "Senior Project Manager"],
    [`finance@${DEMO_DOMAIN}`, "Casey Nguyen", "FINANCE", "Controller"],
    [`viewer@${DEMO_DOMAIN}`, "Riley Patel", "VIEWER", "Field Engineer"],
  ]);
  const admin: Ctx = { orgId: org.id, userId: users.ADMIN!, role: "ADMIN" };
  const est: Ctx = { orgId: org.id, userId: users.ESTIMATOR!, role: "ESTIMATOR" };
  const pm: Ctx = { orgId: org.id, userId: users.PROJECT_MANAGER!, role: "PROJECT_MANAGER" };
  const fin: Ctx = { orgId: org.id, userId: users.FINANCE!, role: "FINANCE" };

  // ── Libraries & templates ───────────────────────────────────────────────────
  await db.costCode.createMany({
    data: COST_CODES.map(([code, description, category, defaultUnit, defaultUnitCost]) => ({
      orgId: org.id,
      code,
      description,
      category,
      defaultUnit,
      defaultUnitCost,
    })),
  });
  for (const t of DEFAULT_COMPLIANCE_TEMPLATES) {
    await db.checklistTemplate.create({
      data: {
        orgId: org.id,
        kind: "COMPLIANCE",
        name: t.name,
        jurisdiction: t.jurisdiction,
        description: t.description,
        items: t.items as Prisma.InputJsonValue,
      },
    });
  }
  await db.checklistTemplate.create({
    data: {
      orgId: org.id,
      kind: "CLOSEOUT",
      name: "Standard public-works closeout",
      jurisdiction: "ANY",
      description: "Default closeout checklist. Edit to match contract requirements.",
      items: DEFAULT_CLOSEOUT_ITEMS as unknown as Prisma.InputJsonValue,
    },
  });
  await db.documentTemplate.create({
    data: {
      orgId: org.id,
      kind: "CAPABILITY_STATEMENT",
      name: "Capability statement (default)",
      config: {
        accentColor: "#1B3655",
        headerText: "Capability Statement — demo company",
        footerText: "Fictional demonstration company",
        sections: {},
      },
    },
  });

  // ── CRM ─────────────────────────────────────────────────────────────────────
  const agencyIds: Record<string, string> = {};
  const contactFirst = ["Morgan", "Avery", "Quinn", "Harper", "Rowan", "Elliot", "Sage", "Blake"];
  const contactLast = [
    "Delgado",
    "Chen",
    "Okafor",
    "Lindqvist",
    "Ramirez",
    "Sutherland",
    "Kowalski",
    "Abernathy",
  ];
  for (const [i, a] of AGENCIES.entries()) {
    const c = await db.company.create({
      data: {
        orgId: org.id,
        type: "AGENCY",
        name: a.name,
        governmentLevel: a.level,
        city: a.city,
        state: a.state,
        notes: "Agency record for demo purposes. Contacts are fictional.",
      },
    });
    agencyIds[a.name] = c.id;
    await db.contact.create({
      data: {
        orgId: org.id,
        companyId: c.id,
        firstName: contactFirst[i]!,
        lastName: contactLast[i]!,
        title: a.level === "FEDERAL" ? "Contracting Officer (fictional)" : "Procurement Officer (fictional)",
        email: `${contactFirst[i]!.toLowerCase()}.${contactLast[i]!.toLowerCase()}@agency-contact.example`,
        phone: `(305) 555-01${String(60 + i)}`,
      },
    });
    await recordActivity(
      admin,
      "Company",
      c.id,
      i % 2 ? "CALL" : "MEETING",
      i % 2
        ? "Called to confirm pre-bid site visit schedule."
        : "Attended industry day / outreach session (illustrative).",
    );
  }
  const commercial = await db.company.create({
    data: {
      orgId: org.id,
      type: "COMMERCIAL_CLIENT",
      name: "Bayfront Logistics Park (demo)",
      city: "Medley",
      state: "FL",
      notes: "Private industrial park owner — fictional.",
    },
  });
  await db.contact.create({
    data: {
      orgId: org.id,
      companyId: commercial.id,
      firstName: "Jamie",
      lastName: "Castellanos",
      title: "Facilities Director",
      email: "jamie@bayfront-logistics.example",
    },
  });

  const subIds: Record<string, string> = {};
  for (const [i, s] of SUBCONTRACTORS.entries()) {
    const c = await db.company.create({
      data: {
        orgId: org.id,
        type: "SUBCONTRACTOR",
        name: s.name,
        trades: s.trades,
        city: s.city,
        state: s.state,
        phone: `(954) 555-02${String(10 + i)}`,
        email: `bids@${s.name.split(" ")[0]!.toLowerCase()}.example`,
      },
    });
    subIds[s.name] = c.id;
    await db.contact.create({
      data: {
        orgId: org.id,
        companyId: c.id,
        firstName: s.contact[0],
        lastName: s.contact[1],
        title: s.contact[2],
        email: `${s.contact[0].toLowerCase()}@${s.name.split(" ")[0]!.toLowerCase()}.example`,
      },
    });
    await db.insurancePolicy.create({
      data: {
        orgId: org.id,
        companyId: c.id,
        policyType: "General liability",
        carrier: "Example Mutual (demo)",
        policyNumber: `GL-DEMO-${1000 + i}`,
        coverageAmount: "1000000.00",
        expiresAt: day(i === 1 ? 18 : i === 4 ? 52 : 120 + i * 20),
      },
    });
    if (i % 2 === 0)
      await db.certification.create({
        data: {
          orgId: org.id,
          companyId: c.id,
          kind: "CERTIFICATION",
          name: i === 0 ? "DBE certification (demo)" : "SBE certification (demo)",
          issuer: "Example certifying agency",
          number: `CERT-DEMO-${200 + i}`,
          expiresAt: day(i === 2 ? 26 : 300),
        },
      });
  }
  for (const s of SUPPLIERS)
    await db.company.create({
      data: { orgId: org.id, type: "SUPPLIER", name: s.name, trades: s.trades, city: s.city, state: s.state },
    });

  // Own credentials (recorded by the company; BidWorks does not verify them)
  await db.certification.createMany({
    data: [
      {
        orgId: org.id,
        kind: "REGISTRATION",
        name: "SAM.gov entity registration (demo record)",
        issuer: "SAM.gov",
        number: "SRCDEMO00001",
        expiresAt: day(45),
        notes: "Demo record — renew annually in SAM.gov.",
      },
      {
        orgId: org.id,
        kind: "LICENSE",
        name: "State certified general contractor license (demo)",
        issuer: "State licensing board (example)",
        number: "CGC-DEMO-0001",
        expiresAt: day(410),
      },
      {
        orgId: org.id,
        kind: "REGISTRATION",
        name: "State DOT contractor prequalification (demo)",
        issuer: "State DOT (example)",
        number: "PQ-DEMO-7781",
        expiresAt: day(210),
      },
      {
        orgId: org.id,
        kind: "REGISTRATION",
        name: "County vendor registration (demo)",
        issuer: "County procurement (example)",
        number: "V-DEMO-55120",
        expiresAt: day(25),
      },
      {
        orgId: org.id,
        kind: "CERTIFICATION",
        name: "Small business size status (self-declared)",
        issuer: "Self-certified in SAM (demo)",
        notes: "Self-declared; verify size standard for each NAICS.",
      },
    ],
  });
  await db.insurancePolicy.createMany({
    data: [
      {
        orgId: org.id,
        policyType: "Commercial general liability",
        carrier: "Example Casualty Co. (demo)",
        policyNumber: "CGL-DEMO-001",
        coverageAmount: "2000000.00",
        expiresAt: day(130),
      },
      {
        orgId: org.id,
        policyType: "Commercial auto",
        carrier: "Example Casualty Co. (demo)",
        policyNumber: "AUTO-DEMO-001",
        coverageAmount: "1000000.00",
        expiresAt: day(130),
      },
      {
        orgId: org.id,
        policyType: "Workers compensation",
        carrier: "Example Comp Fund (demo)",
        policyNumber: "WC-DEMO-001",
        coverageAmount: "1000000.00",
        expiresAt: day(20),
      },
      {
        orgId: org.id,
        policyType: "Umbrella / excess",
        carrier: "Example Specialty (demo)",
        policyNumber: "UMB-DEMO-001",
        coverageAmount: "5000000.00",
        expiresAt: day(130),
      },
    ],
  });

  // ── Opportunities (SAMPLE — fictional, never presented as live SAM.gov data) ─
  const AGENCY_CODE: Record<string, string> = {
    "National Park Service": "NPS",
    "Federal Highway Administration": "FHWA",
    "Department of the Air Force": "USAF",
    "U.S. Coast Guard": "USCG",
    "Environmental Protection Agency": "EPA",
    "U.S. Department of Transportation": "DOT",
    "Florida Department of Transportation": "FDOT",
    "Miami-Dade County": "MDC",
  };
  const deadlines = [24, 6, 45, 14, 30, 3, 21, 60, 38, 11, 19, 52, 33, 75, 9, 27, 17, 12, 40, 58];
  const opps: NormalizedOpportunity[] = [];
  const variants = ["Phase 2", "FY27", "Area B"];
  for (let n = 0; n < 34; n++) {
    const t = OPP_TEMPLATES[n % OPP_TEMPLATES.length]!;
    const variant = n >= OPP_TEMPLATES.length ? ` — ${variants[n % variants.length]}` : "";
    const dl = n < 20 ? deadlines[n]! : Math.floor(rand() * 80) - 12;
    const title = `${t.title}${variant}`;
    const solicitationNumber = `DEMO-${AGENCY_CODE[t.agency]}-26-${String(1001 + n)}`;
    opps.push({
      source: "SAMPLE",
      externalId: `sample-${String(n + 1).padStart(3, "0")}`,
      solicitationNumber,
      title,
      agency: t.agency,
      department: t.dept,
      office: t.office,
      noticeType: t.type,
      solicitationType: classifySolicitation(t.type, title, solicitationNumber),
      naicsCode: t.naics,
      pscCode: t.psc,
      setAside: t.setAside?.[1] ?? null,
      setAsideCode: t.setAside?.[0] ?? null,
      popCity:
        n >= OPP_TEMPLATES.length
          ? pick(["Homestead", "Naples", "Fort Myers", "Savannah", "Mobile", "Charleston"])
          : t.city,
      popState: n >= OPP_TEMPLATES.length ? pick(["FL", "GA", "AL", "SC", "FL"]) : t.state,
      popZip: null,
      popCountry: "USA",
      postedDate: day(-Math.floor(5 + rand() * 40), 12),
      responseDeadline: day(dl, 19),
      archiveDate: null,
      active: dl > -5,
      description: `${t.desc}\n\nSAMPLE OPPORTUNITY — fictional demonstration record created by the BidWorks seed. It is not a real solicitation and does not come from SAM.gov or any agency portal.`,
      descriptionUrl: null,
      sourceUrl: null,
      attachments: [],
      contacts: [{ name: "Sample Contracting Officer", email: "co@agency-contact.example", type: "primary" }],
    });
  }
  await upsertOpportunities(org.id, opps);
  // Amendments: deadline extensions on three opportunities
  await upsertOpportunities(
    org.id,
    [0, 3, 8].map((i) => ({
      ...opps[i]!,
      responseDeadline: new Date(opps[i]!.responseDeadline!.getTime() + 7 * 86_400_000),
      description: `${opps[i]!.description}\n\nAmendment 0001 (sample): response date extended by 7 days.`,
    })),
  );
  await db.opportunitySyncRun.create({
    data: {
      orgId: org.id,
      source: "SAMPLE",
      trigger: "IMPORT",
      status: "SUCCEEDED",
      fetched: opps.length,
      created: opps.length,
      updated: 3,
      details: { note: "Demo dataset loaded by seed (fictional SAMPLE records)." },
      finishedAt: new Date(),
    },
  });
  const oppRows = await db.opportunity.findMany({ where: { orgId: org.id }, orderBy: { externalId: "asc" } });
  const oppByTitle = (title: string) => oppRows.find((o) => o.title === title)!;

  // ── Bid pipeline ────────────────────────────────────────────────────────────
  const addBid = async (title: string) => (await addOpportunityToPipeline(est, oppByTitle(title).id)).bid;
  const bA = await addBid("Main Park Road Asphalt Resurfacing");
  const bB = await addBid("Station Site Improvements & Parking");
  const bC = await addBid("Base Parking Apron Crack Seal & Restripe");
  const bD = await addBid("Rest Area Parking Rehabilitation");
  const bE = await addBid("SR 5 Milling & Resurfacing (ITB)");
  const bF = await addBid("County Park Roadway & Parking Resurfacing (ITB)");
  const bG = await addBid("Refuge Entrance Road Rehabilitation");
  const bH = await addBid("Sector Facility Access Road Repaving");
  const bI = await addBid("Laboratory Campus Stormwater Retrofit");
  const bJ = await addBid("Visitor Center Parking Lot Rehabilitation");
  await addBid("Boat Ramp Parking Drainage Repairs");
  const bL = await addBid("Facility Pavement Maintenance IDIQ");
  const bM = await addBid("Research Facility Parking Expansion");
  await db.bid.update({ where: { id: bJ.id }, data: { ownerId: users.ESTIMATOR } });

  const go = ["UNDER_REVIEW", "QUALIFIED", "ESTIMATING", "READY_TO_SUBMIT"] as BidStage[];
  // A, B, C, D, E: approved estimates and submitted
  const eA = await buildEstimate(est, fin, "asphalt", bA.id, { approve: true });
  const eB = await buildEstimate(est, fin, "civil", bB.id, { approve: true });
  const eC = await buildEstimate(est, fin, "facility", bC.id, { approve: true });
  await buildEstimate(est, fin, "asphalt", bD.id, {
    approve: true,
    scale: 0.55,
    name: "Rest area parking — estimate",
  });
  const eE = await buildEstimate(est, fin, "asphalt", bE.id, {
    approve: true,
    scale: 1.25,
    name: "SR 5 M&R — estimate",
  });
  // E gets a revision to show version comparison
  const rev = await createRevision(est, eE.versionId);
  const revLines = await db.estimateLineItem.findMany({
    where: { versionId: rev.id },
    orderBy: { sortOrder: "asc" },
  });
  await saveLineItems(
    est,
    rev.id,
    revLines.map((l) => ({
      costCodeId: l.costCodeId,
      category: l.category,
      description: l.description,
      quantity: l.description.includes("Superpave")
        ? (Number(l.quantity) * 1.06).toFixed(2)
        : l.quantity.toString(),
      unit: l.unit,
      unitCost: l.description.includes("haul") ? "102.00" : l.unitCost.toString(),
      taxable: l.taxable,
    })),
  );
  for (const b of [bA, bB, bC, bD, bE]) await moveTo(est, b.id, [...go, "SUBMITTED"]);
  const priceOf = async (versionId: string) =>
    (await db.estimateVersion.findUniqueOrThrow({ where: { id: versionId } })).totalPrice.toString();
  await moveTo(admin, bA.id, ["AWARDED"], { award: await priceOf(eA.versionId) });
  await moveTo(admin, bB.id, ["AWARDED"], { award: await priceOf(eB.versionId) });
  await moveTo(admin, bC.id, ["AWARDED"], { award: await priceOf(eC.versionId) });
  const dVersion = (
    await db.estimateVersion.findFirstOrThrow({ where: { estimate: { bidId: bD.id }, status: "APPROVED" } })
  ).id;
  await moveTo(admin, bD.id, ["AWARDED"], {
    award: await priceOf(dVersion),
    reason: "Lowest responsive bid at opening",
  });
  await addCompetitor(est, bE.id, {
    name: "Example Paving Group (demo)",
    bidAmount: undefined,
    isWinner: false,
    notes: "Plan holder; bid amount unknown until opening.",
  });
  // F: ready to submit, estimate pending approval
  await moveTo(est, bF.id, go);
  await buildEstimate(est, fin, "asphalt", bF.id, {
    submit: true,
    scale: 0.8,
    name: "County parks resurfacing — estimate",
  });
  await db.bid.update({ where: { id: bF.id }, data: { dueAt: day(3, 19) } });
  // G: estimating with draft estimate; H qualified; I under review
  await moveTo(est, bG.id, ["UNDER_REVIEW", "QUALIFIED", "ESTIMATING"]);
  await buildEstimate(est, fin, "civil", bG.id, {
    scale: 1.4,
    name: "Refuge entrance road — working estimate",
  });
  await db.bid.update({ where: { id: bG.id }, data: { dueAt: day(6, 19) } });
  await recordBidDecision(
    est,
    bH.id,
    "BID",
    "Strong NAICS fit, local crew availability, SDVOSB teaming partner identified",
  );
  await moveTo(est, bI.id, ["UNDER_REVIEW"]);
  await addBidNote(
    est,
    bI.id,
    "Stormwater retrofit includes permeable pavement — confirm installer certification requirement in specs.",
  );
  await recordBidDecision(est, bL.id, "NO_BID", "8(a) set-aside — company does not hold 8(a) certification");
  await moveTo(est, bM.id, ["CANCELLED"], {
    reason: "Outside service area (MA); agency later cancelled the solicitation",
  });
  await createTask(est, {
    title: "Request MOT quotes for county parks bid",
    bidId: bF.id,
    assigneeId: users.ESTIMATOR,
    dueAt: day(1),
  });
  await createTask(est, {
    title: "Site visit — refuge entrance road",
    bidId: bG.id,
    assigneeId: users.ESTIMATOR,
    dueAt: day(2),
  });
  await createTask(admin, {
    title: "Review bonding capacity for FDOT SR 5 award",
    bidId: bE.id,
    assigneeId: users.FINANCE,
    dueAt: day(4),
  });

  // Historical bids (imported records) to give 12 months of win/loss history
  const hist: [string, string, BidStage, number, string, string | null, string][] = [
    [
      "Coastal Trail Parking Resurfacing",
      "National Park Service",
      "AWARDED",
      330,
      "612400.00",
      "612400.00",
      "Awarded — lowest price technically acceptable",
    ],
    [
      "County Fleet Yard Paving",
      "Miami-Dade County",
      "AWARDED",
      250,
      "448900.00",
      "448900.00",
      "Awarded at bid opening",
    ],
    [
      "Levee Access Road Repairs",
      "U.S. Department of Transportation",
      "LOST",
      300,
      "1284000.00",
      null,
      "Lost on price — 6.8% above low bidder",
    ],
    [
      "Airfield Perimeter Road Overlay",
      "Department of the Air Force",
      "LOST",
      210,
      "936500.00",
      null,
      "Lost — awardee had prior base experience",
    ],
    [
      "Interchange Ramp Resurfacing",
      "Florida Department of Transportation",
      "LOST",
      160,
      "2215000.00",
      null,
      "Lost on price — 3.1% above low bidder",
    ],
    [
      "Coast Guard Housing Area Drainage",
      "U.S. Coast Guard",
      "LOST",
      95,
      "538200.00",
      null,
      "Lost — technical score on schedule approach",
    ],
    [
      "Wetland Boardwalk Parking",
      "Environmental Protection Agency",
      "NO_BID",
      120,
      "0",
      null,
      "Specialty boardwalk scope outside core capability",
    ],
    [
      "Transit Hub Parking Restripe",
      "Miami-Dade County",
      "AWARDED",
      60,
      "126750.00",
      "126750.00",
      "Awarded — sole responsive bid",
    ],
  ];
  const histBids: Record<string, string> = {};
  for (const [title, agency, stage, ago, value, award, reason] of hist) {
    const submittedAt = day(-ago - 20);
    const decided = day(-ago);
    const b = await db.bid.create({
      data: {
        orgId: org.id,
        title,
        agencyName: agency,
        clientId: agencyIds[agency],
        solicitationNumber: `DEMO-HIST-${Math.floor(rand() * 9000 + 1000)}`,
        serviceLine: /drain/i.test(title)
          ? "DRAINAGE_UTILITIES"
          : /restripe/i.test(title)
            ? "STRIPING_SIGNAGE"
            : "ASPHALT_PAVING",
        stage,
        isHistorical: true,
        decision: stage === "NO_BID" ? "NO_BID" : "BID",
        decisionReason: stage === "NO_BID" ? reason : null,
        bidValue: stage === "NO_BID" ? null : value,
        expectedMarginPct: stage === "NO_BID" ? null : (8 + rand() * 6).toFixed(2),
        awardAmount: award,
        winLossReason: reason,
        submittedAt: stage === "NO_BID" ? null : submittedAt,
        awardedAt: stage === "AWARDED" ? decided : null,
        closedAt: decided,
        dueAt: submittedAt,
        createdAt: day(-ago - 45),
        stageChangedAt: decided,
        ownerId: users.ESTIMATOR,
        stageHistory: {
          create: [
            { toStage: "DISCOVERED", createdAt: day(-ago - 45) },
            ...(stage !== "NO_BID"
              ? [
                  {
                    fromStage: "READY_TO_SUBMIT" as const,
                    toStage: "SUBMITTED" as const,
                    createdAt: submittedAt,
                  },
                ]
              : []),
            {
              fromStage: stage === "NO_BID" ? ("UNDER_REVIEW" as const) : ("SUBMITTED" as const),
              toStage: stage,
              reason,
              createdAt: decided,
            },
          ],
        },
      },
    });
    histBids[title] = b.id;
    if (stage === "LOST") {
      await db.bidCompetitor.createMany({
        data: [
          {
            bidId: b.id,
            name: "Example Paving Group (demo)",
            bidAmount: (Number(value) * 0.95).toFixed(2),
            isWinner: true,
          },
          { bidId: b.id, name: "Sunbelt Road Builders (demo)", bidAmount: (Number(value) * 1.04).toFixed(2) },
        ],
      });
    }
  }

  // Backdate the active-pipeline award/submission timeline for realistic analytics
  const backdate = async (bidId: string, createdAgo: number, submittedAgo: number, awardedAgo?: number) => {
    await db.bid.update({
      where: { id: bidId },
      data: {
        createdAt: day(-createdAgo),
        submittedAt: day(-submittedAgo),
        ...(awardedAgo !== undefined
          ? { awardedAt: day(-awardedAgo), closedAt: day(-awardedAgo), stageChangedAt: day(-awardedAgo) }
          : {}),
      },
    });
  };
  await backdate(bA.id, 170, 140, 120);
  await backdate(bB.id, 280, 255, 240);
  await backdate(bC.id, 360, 345, 330);
  await backdate(bD.id, 40, 18, 5);
  await backdate(bE.id, 30, 10);

  // ── Projects ────────────────────────────────────────────────────────────────
  const pA = (await convertBidToProject(pm, bA.id)).project;
  const pB = (await convertBidToProject(pm, bB.id)).project;
  const pC = (await convertBidToProject(pm, bC.id)).project;
  const setDates = (id: string, start: number, end: number, extra: Prisma.ProjectUpdateInput = {}) =>
    db.project.update({
      where: { id },
      data: { startDate: day(-start), plannedEndDate: day(end), createdAt: day(-start), ...extra },
    });
  await setDates(pA.id, 110, 75, {
    location: "Homestead, FL (illustrative)",
    description:
      "Mill and resurface 3.2 miles of park road with base repairs, friction course and thermoplastic striping under active visitor traffic.",
  });
  await setDates(pB.id, 230, -5, {
    location: "Miami Beach, FL (illustrative)",
    description:
      "Station site improvements: storm drainage, curb, sidewalks, base and asphalt parking, striping and sod.",
  });
  await setDates(pC.id, 320, -210, {
    location: "Homestead, FL (illustrative)",
    description:
      "Crack routing/sealing of vehicle parking aprons, patching and restriping with DoD-approved paint.",
  });
  for (const [pid, offsets] of [
    [pA.id, [-96, -80, 45, 75]],
    [pB.id, [-215, -200, -20, 10]],
    [pC.id, [-305, -295, -230, -210]],
  ] as const) {
    const ms = await db.milestone.findMany({ where: { projectId: pid }, orderBy: { sortOrder: "asc" } });
    for (const [i, m] of ms.entries()) {
      const due = day(offsets[i]!);
      await db.milestone.update({
        where: { id: m.id },
        data: {
          dueDate: due,
          status: due < NOW ? "COMPLETE" : i === 2 && pid === pA.id ? "IN_PROGRESS" : "PLANNED",
          completedAt: due < NOW ? due : null,
        },
      });
    }
  }
  await addMilestone(pm, pA.id, { name: "Friction course placement", dueDate: day(5) });
  await addMilestone(pm, pA.id, { name: "Final striping", dueDate: day(38) });

  // Status progression
  await changeProjectStatus(pm, pA.id, "PRE_CONSTRUCTION");
  await changeProjectStatus(pm, pA.id, "ACTIVE");
  for (const s of ["PRE_CONSTRUCTION", "ACTIVE", "SUBSTANTIAL_COMPLETION", "CLOSEOUT"] as const)
    await changeProjectStatus(pm, pB.id, s);
  for (const s of ["PRE_CONSTRUCTION", "ACTIVE", "SUBSTANTIAL_COMPLETION", "CLOSEOUT"] as const)
    await changeProjectStatus(pm, pC.id, s);
  await updateProject(pm, pA.id, { percentComplete: 46 });
  await updateProject(pm, pB.id, { percentComplete: 98 });

  // Actual costs — P1 ≈ 52% of budget, P2 ≈ 93% (crosses alert threshold), P3 ≈ 96%
  const addCosts = async (projectId: string, fraction: number, perLine: number, startAgo: number) => {
    const lines = await db.budgetLine.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } });
    const vendors: Record<string, string> = {
      MATERIALS: "Redland Asphalt Plant (demo)",
      SUBCONTRACTOR: "SafeLane Traffic Control (demo)",
      TRANSPORTATION: "Gulfstream Hauling (demo)",
      EQUIPMENT: "Southpoint Equipment Rentals (demo)",
      LABOR: "Payroll",
      MOBILIZATION: "Internal",
      PERMITS: "Permitting agency (demo)",
      OVERHEAD: "Internal allocation",
      CONTINGENCY: "Various",
      BONDS_INSURANCE: "Example Surety (demo)",
      TAX: "Sales tax",
    };
    let n = 0;
    for (const line of lines) {
      const share = (Number(line.amount) * fraction) / perLine;
      for (let k = 0; k < perLine; k++, n++) {
        if (share < 1) continue;
        // Vary each entry ±8% around its share while keeping the line total exact.
        const jitter = k === perLine - 1 ? 0 : (rand() - 0.5) * 0.16;
        const amount =
          k === perLine - 1 ? Number(line.amount) * fraction - share * (perLine - 1) : share * (1 + jitter);
        await addProjectCost(pm, projectId, {
          category: line.category,
          description: `${line.description} — ${k === 0 ? "progress" : "additional"} cost`,
          vendor: vendors[line.category] ?? "Various",
          amount: amount.toFixed(2),
          incurredAt: day(
            -startAgo +
              Math.floor(((n % (lines.length * perLine)) / (lines.length * perLine)) * (startAgo - 3)),
          ),
          reference: `INV-${10000 + n}`,
          budgetLineId: line.id,
        });
      }
    }
  };
  await addCosts(pA.id, 0.52, 2, 95);
  await addCosts(pB.id, 0.93, 2, 215);
  await addCosts(pC.id, 0.96, 1, 300);

  // Change orders
  const co1 = (
    await createChangeOrder(pm, pA.id, {
      title: "Additional full-depth base repairs (Sta. 42+00 to 58+50)",
      scopeDescription:
        "Field-verified base failures exceed bid quantity. Add 820 SY full-depth repair including excavation, base replacement and compaction testing.",
      reason: "Differing site condition",
      costImpact: "38450.00",
      budgetImpact: "31200.00",
      scheduleImpactDays: 7,
      idempotencyKey: "seed-co-a1",
    })
  ).changeOrder;
  await submitChangeOrder(pm, co1.id);
  await approveChangeOrder(fin, co1.id, "Approved per field verification report (illustrative)");
  const co2 = (
    await createChangeOrder(pm, pA.id, {
      title: "Extend thermoplastic striping to campground loop",
      scopeDescription:
        "Owner-requested extension of edge and center line striping to campground loop road (2.4 mi).",
      reason: "Owner-requested change",
      costImpact: "12800.00",
      budgetImpact: "10400.00",
      scheduleImpactDays: 2,
      idempotencyKey: "seed-co-a2",
    })
  ).changeOrder;
  await submitChangeOrder(pm, co2.id);
  await startChangeOrderReview(fin, co2.id);
  const co3 = (
    await createChangeOrder(pm, pA.id, {
      title: "Night work premium for entrance station segment",
      scopeDescription: "Request to perform entrance station paving at night to avoid visitor queues.",
      reason: "Contractor-proposed",
      costImpact: "9600.00",
      scheduleImpactDays: 0,
      idempotencyKey: "seed-co-a3",
    })
  ).changeOrder;
  await submitChangeOrder(pm, co3.id);
  await rejectChangeOrder(
    fin,
    co3.id,
    "Owner will manage visitor queues with temporary lane; night work not authorized.",
  );
  await createChangeOrder(pm, pA.id, {
    title: "Replace damaged guardrail end treatment",
    scopeDescription: "Replace one damaged guardrail end terminal discovered during milling operations.",
    reason: "Unforeseen damage",
    costImpact: "6150.00",
    scheduleImpactDays: 1,
    idempotencyKey: "seed-co-a4",
  });
  const coB = (
    await createChangeOrder(pm, pB.id, {
      title: "Additional storm inlet at north lot",
      scopeDescription:
        'Add one Type C inlet and 64 LF of 18" RCP to resolve ponding identified after base placement.',
      reason: "Design clarification",
      costImpact: "14275.00",
      budgetImpact: "11900.00",
      scheduleImpactDays: 4,
      idempotencyKey: "seed-co-b1",
    })
  ).changeOrder;
  await submitChangeOrder(pm, coB.id);
  await approveChangeOrder(admin, coB.id);

  // Submittals (P1)
  const subs: [string, string, string, string, number][] = [
    ["001", "32 12 16", "Superpave SP-12.5 mix design", "Redland Asphalt Plant (demo)", -70],
    ["002", "01 55 26", "Maintenance of traffic plan", "SafeLane Traffic Control (demo)", -75],
    ["003", "32 17 23", "Thermoplastic striping material data", "Brightline Striping Co. (demo)", -3],
    ["004", "32 12 16", "FC-9.5 friction course mix design", "Redland Asphalt Plant (demo)", 4],
    ["005", "31 23 00", "Base repair material — limerock certification", "Biscayne Aggregates (demo)", 9],
    ["006", "01 45 00", "Quality control plan", "Summit Ridge QC", 14],
  ];
  const subIdsByNo: Record<string, string> = {};
  for (const [number, spec, description, party, due] of subs) {
    const s = await createSubmittal(pm, pA.id, {
      number,
      specSection: spec,
      description,
      responsibleParty: party,
      dueDate: day(due),
    });
    subIdsByNo[number] = s.id;
  }
  await submitSubmittal(pm, subIdsByNo["001"]!);
  await reviewSubmittal(pm, subIdsByNo["001"]!, "APPROVED", "");
  await submitSubmittal(pm, subIdsByNo["002"]!);
  await reviewSubmittal(
    pm,
    subIdsByNo["002"]!,
    "APPROVED_AS_NOTED",
    "Add flagger station at visitor center intersection.",
  );
  await submitSubmittal(pm, subIdsByNo["003"]!);
  await startSubmittalReview(pm, subIdsByNo["003"]!);
  await submitSubmittal(pm, subIdsByNo["004"]!);
  await reviewSubmittal(
    pm,
    subIdsByNo["004"]!,
    "REVISE_AND_RESUBMIT",
    'Aggregate gradation outside spec band on 3/8" sieve; resubmit with revised JMF.',
  );
  await submitSubmittal(pm, subIdsByNo["005"]!);

  // Risks
  await addRisk(pm, pA.id, {
    kind: "RISK",
    title: "Peak visitor season traffic",
    description: "Holiday visitor volumes may restrict lane closures.",
    severity: "MEDIUM",
    mitigation: "Front-load entrance segment; weekday-only closures.",
  });
  await addRisk(pm, pA.id, {
    kind: "ISSUE",
    title: "Friction course mix design resubmittal",
    description: "Submittal 004 returned revise & resubmit.",
    severity: "HIGH",
    mitigation: "Plant to provide revised JMF within 5 days.",
  });
  await addRisk(pm, pB.id, {
    kind: "RISK",
    title: "Budget nearly consumed",
    description: "Actual costs above 90% of revised budget with punch list remaining.",
    severity: "HIGH",
    mitigation: "Freeze discretionary spend; track punch list costs daily.",
  });
  await createTask(pm, {
    title: "Coordinate friction course schedule with park",
    projectId: pA.id,
    assigneeId: users.PROJECT_MANAGER,
    dueAt: day(3),
  });
  await createTask(pm, {
    title: "Collect final lien releases",
    projectId: pB.id,
    assigneeId: users.FINANCE,
    dueAt: day(6),
  });

  // Closeout: P2 partial, P3 complete → COMPLETED and published
  const itemsB = await db.closeoutItem.findMany({
    where: { checklist: { projectId: pB.id } },
    orderBy: { sortOrder: "asc" },
  });
  for (const it of itemsB.slice(0, 4))
    await updateCloseoutItem(pm, it.id, { complete: true, notes: "Completed — see project file (demo)." });
  const itemsC = await db.closeoutItem.findMany({ where: { checklist: { projectId: pC.id } } });
  for (const it of itemsC)
    await updateCloseoutItem(pm, it.id, { complete: true, notes: "Completed and filed (demo)." });
  await changeProjectStatus(pm, pC.id, "COMPLETED");
  await db.project.update({ where: { id: pC.id }, data: { actualEndDate: day(-205) } });
  await publishProject(admin, pC.id, {
    publish: true,
    publicTitle: "Airfield Support Area Pavement Maintenance",
    publicSummary:
      "Illustrative project: crack routing and sealing, full-depth patching and restriping of vehicle parking aprons inside an active secured installation, completed without disruption to mission operations.",
    publicClientLabel: "Federal defense installation (illustrative)",
    publicLocation: "South Florida",
    publicYear: NOW.getUTCFullYear() - 1,
  });

  // Historical completed portfolio projects (from historical awarded bids)
  for (const [title, label, summary, years] of [
    [
      "Coastal Trail Parking Resurfacing",
      "Federal land management agency (illustrative)",
      "Illustrative project: resurfacing and ADA restriping of coastal trailhead parking areas within an environmentally sensitive park setting.",
      1,
    ],
    [
      "County Fleet Yard Paving",
      "County government (illustrative)",
      "Illustrative project: heavy-duty asphalt paving and drainage improvements for a county fleet maintenance yard.",
      1,
    ],
    [
      "Transit Hub Parking Restripe",
      "Local transit agency (illustrative)",
      "Illustrative project: night-time restriping and signage replacement at a busy park-and-ride facility.",
      0,
    ],
  ] as const) {
    const bid = await db.bid.findUniqueOrThrow({ where: { id: histBids[title]! } });
    const conv = (await convertBidToProject(admin, bid.id)).project;
    await db.budgetLine.create({
      data: {
        projectId: conv.id,
        category: "MATERIALS",
        description: "Historical budget (imported)",
        amount: (Number(bid.awardAmount) * 0.88).toFixed(2),
        source: "MANUAL",
      },
    });
    await db.project.update({
      where: { id: conv.id },
      data: {
        revisedBudget: (Number(bid.awardAmount) * 0.88).toFixed(2),
        originalBudget: (Number(bid.awardAmount) * 0.88).toFixed(2),
        status: "COMPLETED",
        percentComplete: 100,
        startDate: day(
          -(bid.awardedAt ? Math.round((NOW.getTime() - bid.awardedAt.getTime()) / 86_400_000) : 200) + 10,
        ),
        actualEndDate: day(-30 - years * 60),
        description: summary,
      },
    });
    await db.milestone.updateMany({
      where: { projectId: conv.id },
      data: { status: "COMPLETE", completedAt: day(-40) },
    });
    await db.projectCost.create({
      data: {
        projectId: conv.id,
        category: "MATERIALS",
        description: "Historical actual cost (imported)",
        amount: (Number(bid.awardAmount) * 0.85).toFixed(2),
        incurredAt: day(-60),
        source: "IMPORT",
      },
    });
    await publishProject(admin, conv.id, {
      publish: true,
      publicTitle: title,
      publicSummary: summary,
      publicClientLabel: label,
      publicLocation: "South Florida",
      publicYear: NOW.getUTCFullYear() - years,
    });
  }

  // ── Compliance checklists ───────────────────────────────────────────────────
  const tpl = await db.checklistTemplate.findMany({ where: { orgId: org.id, kind: "COMPLIANCE" } });
  const tplBy = (j: string) => tpl.find((t) => t.jurisdiction === j)!.id;
  const clE = await createChecklistFromTemplate(est, { templateId: tplBy("STATE"), bidId: bE.id });
  const clF = await createChecklistFromTemplate(est, { templateId: tplBy("LOCAL"), bidId: bF.id });
  const clG = await createChecklistFromTemplate(est, { templateId: tplBy("FEDERAL"), bidId: bG.id });
  for (const it of await db.complianceItem.findMany({ where: { checklistId: clE.id } }))
    await updateComplianceItem(est, it.id, {
      status: it.required ? "COMPLETE" : "NOT_APPLICABLE",
      responsibleId: users.ESTIMATOR,
    });
  const fItems = await db.complianceItem.findMany({
    where: { checklistId: clF.id },
    orderBy: { sortOrder: "asc" },
  });
  for (const [i, it] of fItems.entries())
    await updateComplianceItem(est, it.id, {
      status: i < 3 ? "COMPLETE" : i === 3 ? "IN_PROGRESS" : "NOT_STARTED",
      responsibleId: i % 2 ? users.ADMIN : users.ESTIMATOR,
    });
  const gItems = await db.complianceItem.findMany({
    where: { checklistId: clG.id },
    orderBy: { sortOrder: "asc" },
  });
  for (const [i, it] of gItems.slice(0, 4).entries())
    await updateComplianceItem(est, it.id, { status: i < 2 ? "COMPLETE" : "IN_PROGRESS" });

  // ── Subcontractor quotations ────────────────────────────────────────────────
  const qr1 = await createQuoteRequest(est, {
    bidId: bG.id,
    title: "Thermoplastic striping & RPMs — refuge entrance road",
    trade: "Striping",
    scope:
      "Furnish and install thermoplastic edge, center and stop-bar markings (~14,000 LF) and ~650 raised pavement markers on a 1.9-mile rural entrance road. Two mobilizations. Prevailing wage rates apply (illustrative).",
    location: "Titusville, FL area",
    dueAt: day(4, 20),
  });
  await setQuoteRequestPublished(est, qr1.id, true);
  const qr2 = await createQuoteRequest(est, {
    bidId: bF.id,
    title: "Maintenance of traffic — county park resurfacing",
    trade: "MOT / traffic control",
    scope:
      "Provide MOT per standard index for daytime lane closures at three county park roadways over ~20 working days, including devices, flaggers and message boards.",
    location: "Miami, FL",
    dueAt: day(2, 20),
  });
  await setQuoteRequestPublished(est, qr2.id, true);
  await createQuoteRequest(est, {
    bidId: bG.id,
    title: "Survey & layout — refuge entrance road",
    trade: "Survey",
    scope: "Construction layout and as-built survey (draft — not yet published).",
    dueAt: day(5, 20),
  });
  const portal = async (
    slug: string,
    companyName: string,
    contactName: string,
    email: string,
    amount: string,
    incl: string,
    excl: string,
  ) =>
    submitPortalQuote(
      slug,
      { companyName, contactName, email, amount, inclusions: incl, exclusions: excl },
      [],
    );
  const q1 = await portal(
    qr1.publicSlug,
    "Brightline Striping Co. (demo)",
    "Dana Whitfield",
    "dana@brightline.example",
    "21480.00",
    "All thermoplastic & RPMs, layout, 2 mobilizations",
    "Removal of existing markings",
  );
  await portal(
    qr1.publicSlug,
    "Palmetto Markings LLC (demo)",
    "Chris Albright",
    "chris@palmetto-markings.example",
    "19950.00",
    "Thermoplastic, RPMs, 1 mobilization",
    "Second mobilization billed at $2,400; night work",
  );
  await portal(
    qr1.publicSlug,
    "Atlantic Line Works (demo)",
    "Sam Ruiz",
    "sam@atlanticline.example",
    "24300.00",
    "All items, 3 mobilizations, temporary tape",
    "None listed",
  );
  await portal(
    qr2.publicSlug,
    "SafeLane Traffic Control (demo)",
    "Marcus Ortega",
    "marcus@safelane.example",
    "31750.00",
    "Devices, 2 flaggers/day, message boards",
    "Police officers if required",
  );
  await portal(
    qr2.publicSlug,
    "Roadguard MOT Services (demo)",
    "Lee Fontaine",
    "lee@roadguard.example",
    "28900.00",
    "Devices and flaggers",
    "Message boards ($180/day each)",
  );
  await setQuoteStatus(est, q1.quoteId, "UNDER_REVIEW");

  // ── Automation rules ────────────────────────────────────────────────────────
  const webhook = await db.webhookEndpoint.create({
    data: {
      orgId: org.id,
      name: "Zapier catch hook (example — disabled)",
      url: "https://hooks.zapier.com/hooks/catch/0000000/example/",
      encryptedSecret: (await import("../src/lib/crypto")).encrypt("whsec_demo_only_secret"),
      enabled: false,
    },
  });
  const rules: Prisma.AutomationRuleCreateManyInput[] = [
    {
      orgId: org.id,
      name: "Notify estimators of strong new matches",
      trigger: "NEW_MATCHING_OPPORTUNITY",
      conditions: { minScore: 70 },
      actions: [{ type: "notify", roles: ["ESTIMATOR", "ADMIN"], includeOwner: false }],
    },
    {
      orgId: org.id,
      name: "Bid deadline reminders (7 days)",
      trigger: "BID_DEADLINE_APPROACHING",
      conditions: { daysBefore: 7 },
      actions: [
        { type: "notify", roles: [], includeOwner: true },
        { type: "task", title: "Final review before submission: {{title}}", assignTo: "owner", dueInDays: 1 },
        {
          type: "email",
          to: "org_mailbox",
          subject: "Bid deadline: {{title}}",
          body: "{{title}}\n\nDue: {{dueAt}}\nOpen in BidWorks to review the checklist and estimate.",
        },
      ],
    },
    {
      orgId: org.id,
      name: "Award follow-up",
      trigger: "BID_AWARDED",
      conditions: {},
      actions: [
        {
          type: "task",
          title: "Convert to project & schedule kickoff: {{title}}",
          assignTo: "owner",
          dueInDays: 2,
        },
        { type: "notify", roles: ["ADMIN", "PROJECT_MANAGER"], includeOwner: true },
      ],
    },
    {
      orgId: org.id,
      name: "Change order approved → status report",
      trigger: "CHANGE_ORDER_APPROVED",
      conditions: {},
      actions: [
        { type: "notify", roles: ["FINANCE"], includeOwner: true },
        { type: "document", kind: "PROJECT_STATUS_REPORT" },
      ],
    },
    {
      orgId: org.id,
      name: "Expiring credentials (30 days)",
      trigger: "CERTIFICATION_EXPIRING",
      conditions: { daysBefore: 30 },
      actions: [
        { type: "notify", roles: ["ADMIN"], includeOwner: false },
        {
          type: "email",
          to: "org_mailbox",
          subject: "Expiring: {{title}}",
          body: "{{title}}. Renew before it lapses to stay eligible for bids.",
        },
      ],
    },
    {
      orgId: org.id,
      name: "Budget threshold alert",
      trigger: "BUDGET_THRESHOLD_EXCEEDED",
      conditions: {},
      actions: [{ type: "notify", roles: ["FINANCE"], includeOwner: true }],
    },
    {
      orgId: org.id,
      name: "Overdue submittals",
      trigger: "SUBMITTAL_OVERDUE",
      conditions: {},
      actions: [
        { type: "notify", roles: [], includeOwner: true },
        { type: "task", title: "Follow up overdue submittal: {{title}}", assignTo: "owner", dueInDays: 1 },
      ],
    },
    {
      orgId: org.id,
      name: "Post awards to Zapier (example, disabled)",
      trigger: "BID_AWARDED",
      enabled: false,
      conditions: {},
      actions: [{ type: "webhook", endpointId: webhook.id }],
    },
  ];
  await db.automationRule.createMany({ data: rules.map((r) => ({ ...r, createdById: users.ADMIN })) });

  // ── Accounting (pending approval only; nothing is sent anywhere) ────────────
  await requestInvoiceDraft(pm, {
    projectId: pA.id,
    amount: "184250.00",
    description: "Progress billing #3 — milling, base repairs and structural course (demo)",
  });

  // ── Public website inquiries ────────────────────────────────────────────────
  await db.contactSubmission.createMany({
    data: [
      {
        orgId: org.id,
        name: "Pat Lindgren (demo)",
        email: "pat@example.com",
        company: "Example Property Group",
        message: "Requesting a quote for parking lot resurfacing at two retail sites (~6,000 SY).",
        createdAt: day(-3),
      },
      {
        orgId: org.id,
        name: "Robin Achebe (demo)",
        email: "robin@example.org",
        message: "Interested in teaming on an upcoming federal paving solicitation.",
        createdAt: day(-9),
      },
    ],
  });

  // Saved search + bookmarks
  await db.savedSearch.create({
    data: {
      orgId: org.id,
      userId: users.ESTIMATOR!,
      name: "Florida paving, due in 30 days",
      query: { state: "FL", naics: "2373", deadline: "30" },
      notify: true,
    },
  });
  for (const o of oppRows.slice(0, 3))
    await db.bookmark.create({ data: { orgId: org.id, userId: users.ESTIMATOR!, opportunityId: o.id } });

  // ── Time-based events, automation execution, email sink ─────────────────────
  await scanDeadlines(NOW);
  const pending = await db.automationEvent.findMany({
    where: { orgId: org.id, processedAt: null },
    orderBy: { createdAt: "asc" },
  });
  let storageOk = true;
  try {
    await ensureBucket();
  } catch {
    storageOk = false;
    logger.warn(
      "Object storage unavailable — skipping document generation (start the s3 service and re-run the seed).",
    );
  }
  for (const e of pending) await processEvent(e.id);
  for (const m of await db.emailOutbox.findMany({ where: { orgId: org.id, status: "QUEUED" } }))
    await deliverEmail(m.id).catch(() => undefined);

  if (storageOk) {
    await generateDocument(admin, "CAPABILITY_STATEMENT", org.id);
    await generateDocument(admin, "PAST_PERFORMANCE", org.id);
    await generateDocument(est, "ESTIMATE_SUMMARY", eA.versionId);
    await generateDocument(est, "BID_COVER_SHEET", bE.id);
    await generateDocument(est, "INTERNAL_BID_FORM", bF.id);
    await generateDocument(est, "COMPLIANCE_CHECKLIST", clF.id);
    await generateDocument(pm, "CHANGE_ORDER", co1.id);
    await generateDocument(pm, "CLOSEOUT_REPORT", pC.id);
    await saveVersionAsTemplate(
      est,
      eA.versionId,
      "Park / federal road resurfacing",
      "Mill & overlay with friction course and thermoplastic striping",
    );
    await saveVersionAsTemplate(
      est,
      eB.versionId,
      "Federal site improvements",
      "Drainage, curb, sidewalk, base, asphalt parking",
    );
    await saveVersionAsTemplate(
      est,
      eC.versionId,
      "Base pavement maintenance task order",
      "Crack seal, patch, mill & overlay, restripe",
    );
  }

  // ── Administrator work queue (demo) ────────────────────────────────────────
  for (const [title, bidId, projectId, due] of [
    ["Approve SR 5 bid price before submission deadline review", bE.id, undefined, 1],
    ["Sign subcontract for MOT on county parks resurfacing", bF.id, undefined, 2],
    ["Review change order #2 (campground striping) with finance", undefined, pA.id, 3],
    ["Renew county vendor registration (expires in 25 days)", undefined, undefined, 7],
    ["Confirm bonding capacity letter for Q1 pursuits", undefined, undefined, -1],
  ] as const) {
    await createTask(admin, { title, bidId, projectId, assigneeId: users.ADMIN, dueAt: day(due) });
  }

  // Keep the demo inbox realistic: only the most recent notifications stay unread.
  for (const userId of Object.values(users)) {
    const keep = await db.notification.findMany({
      where: { orgId: org.id, userId, readAt: null },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true },
    });
    await db.notification.updateMany({
      where: { orgId: org.id, userId, readAt: null, id: { notIn: keep.map((n) => n.id) } },
      data: { readAt: new Date() },
    });
  }

  // ── Second organization (tenant-isolation demo) ─────────────────────────────
  const other = await db.organization.create({
    data: {
      name: "Coastal Demo Paving",
      slug: "coastal-demo",
      isDemo: true,
      naicsCodes: ["237310"],
      serviceStates: ["GA"],
    },
  });
  const otherUsers = await createUsers(other.id, [
    ["admin@coastal.example", "Morgan Hale", "ADMIN", "Owner"],
  ]);
  const otherCo = await db.company.create({
    data: {
      orgId: other.id,
      type: "AGENCY",
      name: "Example City Public Works (other tenant)",
      governmentLevel: "LOCAL",
    },
  });
  await db.bid.create({
    data: {
      orgId: other.id,
      title: "Other tenant — confidential bid",
      clientId: otherCo.id,
      ownerId: otherUsers.ADMIN,
      stageHistory: { create: { toStage: "DISCOVERED" } },
    },
  });

  logger.info({ ms: Date.now() - t0, opportunities: opps.length, storage: storageOk }, "demo seed complete");
}

main()
  .then(() => db.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await db.$disconnect();
    process.exit(1);
  });
