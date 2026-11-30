import type { DocumentKind } from "@prisma/client";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { dec, formatPct, formatUSD } from "@/lib/money";
import { formatDate, titleCase } from "@/lib/utils";
import type { Ctx } from "../context";
import { calculateEstimate } from "../estimating/engine";
import { complianceProgress, COMPLIANCE_DISCLAIMER } from "../compliance/logic";
import { projectFinancials } from "../services/projects";
import { STAGE_LABELS } from "../bids/state-machine";
import { capabilityProfile } from "../opportunities/sync";
import { scoreOpportunity, RELEVANCE_DISCLAIMER } from "../opportunities/relevance";
import { GENERIC_NOTICE, type DocModel } from "./model";

async function org(ctx: Ctx) {
  return db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
}

async function pastPerformanceProjects(orgId: string) {
  return db.project.findMany({
    where: { orgId, status: { in: ["COMPLETED", "CLOSEOUT", "SUBSTANTIAL_COMPLETION", "ACTIVE"] } },
    include: { client: true },
    orderBy: [{ status: "desc" }, { revisedContractValue: "desc" }],
    take: 12,
  });
}

export async function buildModel(ctx: Ctx, kind: DocumentKind, ref: string): Promise<DocModel> {
  const o = await org(ctx);
  const base = { orgName: o.name, notice: GENERIC_NOTICE };
  switch (kind) {
    case "CAPABILITY_STATEMENT": {
      if (ref !== o.id) throw new NotFoundError("Organization");
      const [certs, projects] = await Promise.all([
        db.certification.findMany({ where: { orgId: o.id, companyId: null }, orderBy: { name: "asc" } }),
        pastPerformanceProjects(o.id),
      ]);
      const now = new Date();
      return {
        ...base,
        title: "Capability Statement",
        subtitle: [o.legalName ?? o.name, [o.city, o.state].filter(Boolean).join(", ")]
          .filter(Boolean)
          .join(" — "),
        meta: [
          ["UEI", o.uei ?? "Not recorded"],
          ["CAGE", o.cageCode ?? "Not recorded"],
          ["Primary NAICS", o.naicsCodes[0] ?? "Not recorded"],
        ],
        sections: [
          {
            key: "overview",
            heading: "Company overview",
            kind: "paragraph",
            text: o.overview ?? "No overview recorded in organization settings.",
          },
          { key: "competencies", heading: "Core competencies", kind: "bullets", items: o.coreCompetencies },
          { key: "differentiators", heading: "Differentiators", kind: "bullets", items: o.differentiators },
          {
            key: "identifiers",
            heading: "Company data",
            kind: "kv",
            rows: [
              ["UEI", o.uei ?? "—"],
              ["CAGE code", o.cageCode ?? "—"],
              ["NAICS codes", o.naicsCodes.join(", ") || "—"],
              ["PSC codes", o.pscCodes.join(", ") || "—"],
              ["Service area", o.serviceStates.join(", ") || "—"],
              [
                "Self-declared socio-economic status",
                o.socioEconomicStatuses.map(titleCase).join(", ") || "None declared",
              ],
            ],
          },
          {
            key: "certifications",
            heading: "Certifications, licenses & registrations (as recorded)",
            kind: "table",
            columns: ["Credential", "Issuer", "Number", "Expires"],
            rows: certs.map((c) => [
              c.name,
              c.issuer ?? "—",
              c.number ?? "—",
              c.expiresAt ? `${formatDate(c.expiresAt)}${c.expiresAt < now ? " (EXPIRED)" : ""}` : "—",
            ]),
          },
          {
            key: "pastPerformance",
            heading: "Selected past performance (from project records)",
            kind: "table",
            columns: ["Project", "Client", "Value", "Status"],
            align: ["left", "left", "right", "left"],
            rows: projects
              .slice(0, 6)
              .map((p) => [
                p.name,
                p.client?.name ?? "—",
                formatUSD(p.revisedContractValue),
                titleCase(p.status),
              ]),
          },
          {
            key: "contact",
            heading: "Contact",
            kind: "kv",
            rows: [
              ["Phone", o.phone ?? "—"],
              ["Email", o.email ?? "—"],
              ["Website", o.website ?? "—"],
              ["Address", [o.addressLine1, o.city, o.state, o.postalCode].filter(Boolean).join(", ") || "—"],
            ],
          },
        ],
        notice:
          "Credentials listed are as recorded by the company and must be independently verified. " +
          GENERIC_NOTICE,
      };
    }
    case "PAST_PERFORMANCE": {
      if (ref !== o.id) throw new NotFoundError("Organization");
      const projects = await pastPerformanceProjects(o.id);
      const total = projects.reduce((s, p) => s.plus(dec(p.revisedContractValue)), dec(0));
      return {
        ...base,
        title: "Past Performance Report",
        subtitle: `${projects.length} projects from BidWorks project records`,
        meta: [
          ["Projects", String(projects.length)],
          ["Combined contract value", formatUSD(total)],
          ["Generated", formatDate(new Date())],
        ],
        sections: [
          {
            key: "summary",
            heading: "Summary",
            kind: "paragraph",
            text: `This report lists projects recorded in BidWorks with status Active or later. Contract values reflect the revised contract value including approved change orders. Client references should be confirmed before submission.`,
          },
          {
            key: "projects",
            heading: "Projects",
            kind: "table",
            columns: ["No.", "Project", "Client", "Original", "Revised", "Status"],
            align: ["left", "left", "left", "right", "right", "left"],
            rows: projects.map((p) => [
              p.number,
              p.name,
              p.client?.name ?? "—",
              formatUSD(p.originalContractValue),
              formatUSD(p.revisedContractValue),
              titleCase(p.status),
            ]),
            totals: ["", "Total", "", "", formatUSD(total), ""],
          },
          {
            key: "details",
            heading: "Project details",
            kind: "bullets",
            items: projects.map(
              (p) =>
                `${p.number} ${p.name}: ${p.description ?? "No description recorded"} (${formatDate(p.startDate)} – ${p.actualEndDate ? formatDate(p.actualEndDate) : "ongoing"}, ${p.percentComplete}% complete)`,
            ),
          },
        ],
      };
    }
    case "ESTIMATE_SUMMARY": {
      const v = await db.estimateVersion.findFirst({
        where: { id: ref, estimate: { orgId: ctx.orgId } },
        include: { lineItems: { orderBy: { sortOrder: "asc" } }, estimate: { include: { bid: true } } },
      });
      if (!v) throw new NotFoundError("Estimate version");
      const t = calculateEstimate(v.lineItems, v);
      return {
        ...base,
        title: "Estimate Summary",
        subtitle: `${v.estimate.name} — version ${v.versionNumber} (${titleCase(v.status)})`,
        meta: [
          ["Bid", v.estimate.bid?.solicitationNumber ?? v.estimate.bid?.title ?? "—"],
          ["Total price", formatUSD(t.totalPrice)],
          ["Gross margin", formatPct(t.grossMarginPct)],
        ],
        sections: [
          {
            key: "breakdown",
            heading: "Direct cost by category",
            kind: "table",
            columns: ["Category", "Amount", "% of direct"],
            align: ["left", "right", "right"],
            rows: Object.entries(t.byCategory)
              .filter(([, a]) => !a.isZero())
              .map(([c, a]) => [
                titleCase(c),
                formatUSD(a),
                t.directCost.isZero() ? "—" : formatPct(a.dividedBy(t.directCost).times(100)),
              ]),
            totals: ["Direct cost", formatUSD(t.directCost), "100.0%"],
          },
          {
            key: "lines",
            heading: "Line items",
            kind: "table",
            columns: ["Description", "Qty", "Unit", "Unit cost", "Extended"],
            align: ["left", "right", "left", "right", "right"],
            rows: v.lineItems.map((l, i) => [
              l.description,
              dec(l.quantity).toString(),
              l.unit,
              formatUSD(l.unitCost),
              formatUSD(t.lineExtended[i]),
            ]),
          },
          {
            key: "pricing",
            heading: "Pricing build-up",
            kind: "kv",
            rows: [
              ["Direct cost", formatUSD(t.directCost)],
              [
                `Sales tax (${dec(v.taxPct).toString()}% of taxable ${formatUSD(t.taxableBase)})`,
                formatUSD(t.taxAmount),
              ],
              [`Overhead (${dec(v.overheadPct).toString()}% of direct)`, formatUSD(t.overheadAmount)],
              [
                `Contingency (${dec(v.contingencyPct).toString()}% of direct)`,
                formatUSD(t.contingencyAmount),
              ],
              [
                `Bonds & insurance (${dec(v.bondInsurancePct).toString()}% of price before bonds)`,
                formatUSD(t.bondInsuranceAmount),
              ],
              ["Total cost", formatUSD(t.totalCost)],
              [
                `Profit (${dec(v.profitPct).toString()}% markup on cost before bonds)`,
                formatUSD(t.profitAmount),
              ],
              ["Total price", formatUSD(t.totalPrice)],
              ["Markup (profit ÷ total cost)", formatPct(t.markupPct, 2)],
              ["Gross margin (profit ÷ total price)", formatPct(t.grossMarginPct, 2)],
            ],
          },
          { key: "notes", heading: "Notes", kind: "paragraph", text: v.notes ?? "—" },
        ],
      };
    }
    case "BID_COVER_SHEET":
    case "INTERNAL_BID_FORM": {
      const bid = await db.bid.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        include: { opportunity: true, checklist: { orderBy: { sortOrder: "asc" } }, client: true },
      });
      if (!bid) throw new NotFoundError("Bid");
      const approved = await db.estimateVersion.findFirst({
        where: { status: "APPROVED", estimate: { bidId: bid.id } },
        orderBy: { approvedAt: "desc" },
        include: { estimate: true },
      });
      const price = approved?.totalPrice ?? bid.bidValue;
      if (kind === "BID_COVER_SHEET") {
        return {
          ...base,
          title: "Bid Cover Sheet",
          subtitle: bid.title,
          meta: [
            ["Solicitation", bid.solicitationNumber ?? "—"],
            ["Agency", bid.agencyName ?? bid.client?.name ?? "—"],
            ["Due", bid.dueAt ? formatDate(bid.dueAt) : "—"],
          ],
          sections: [
            {
              key: "bidder",
              heading: "Bidder",
              kind: "kv",
              rows: [
                ["Company", o.legalName ?? o.name],
                ["UEI", o.uei ?? "—"],
                ["CAGE", o.cageCode ?? "—"],
                [
                  "Address",
                  [o.addressLine1, o.city, o.state, o.postalCode].filter(Boolean).join(", ") || "—",
                ],
                ["Phone / email", [o.phone, o.email].filter(Boolean).join(" / ") || "—"],
              ],
            },
            {
              key: "solicitation",
              heading: "Solicitation",
              kind: "kv",
              rows: [
                ["Title", bid.title],
                ["Number", bid.solicitationNumber ?? "—"],
                ["Issuing office", bid.opportunity?.office ?? "—"],
                ["Type", bid.opportunity ? titleCase(bid.opportunity.solicitationType) : "—"],
                [
                  "Place of performance",
                  [bid.opportunity?.popCity, bid.opportunity?.popState].filter(Boolean).join(", ") || "—",
                ],
              ],
            },
            {
              key: "price",
              heading: "Bid price",
              kind: "kv",
              rows: [
                ["Total bid price", price ? formatUSD(price) : "Not yet priced"],
                ["Basis", approved ? `Approved estimate v${approved.versionNumber}` : "No approved estimate"],
              ],
            },
            {
              key: "signatures",
              heading: "Authorization",
              kind: "signatures",
              lines: ["Authorized signatory — name & title", "Date"],
            },
          ],
          notice:
            "Internal cover sheet. Use the official forms required by the solicitation for submission. " +
            GENERIC_NOTICE,
        };
      }
      const profile = await capabilityProfile(ctx.orgId);
      const rel = bid.opportunity ? scoreOpportunity(bid.opportunity, profile) : null;
      return {
        ...base,
        title: "Internal Bid / No-Bid Form",
        subtitle: bid.title,
        meta: [
          ["Stage", STAGE_LABELS[bid.stage]],
          ["Decision", titleCase(bid.decision)],
          ["Due", bid.dueAt ? formatDate(bid.dueAt) : "—"],
        ],
        sections: [
          {
            key: "summary",
            heading: "Opportunity summary",
            kind: "kv",
            rows: [
              ["Agency", bid.agencyName ?? "—"],
              ["Solicitation", bid.solicitationNumber ?? "—"],
              ["Service line", titleCase(bid.serviceLine)],
              [
                "NAICS / set-aside",
                `${bid.opportunity?.naicsCode ?? "—"} / ${bid.opportunity?.setAside ?? "None listed"}`,
              ],
              [
                "Relevance",
                rel
                  ? `${rel.score}/100 — ${
                      rel.factors
                        .filter((f) => f.points > 0)
                        .map((f) => f.label)
                        .join(", ") || "no factors matched"
                    }`
                  : "—",
              ],
            ],
          },
          {
            key: "decision",
            heading: "Decision",
            kind: "paragraph",
            text: `${titleCase(bid.decision)}${bid.decisionReason ? `: ${bid.decisionReason}` : ""}. ${RELEVANCE_DISCLAIMER}`,
          },
          {
            key: "checklist",
            heading: "Submission checklist",
            kind: "table",
            columns: ["Item", "Required", "Status"],
            rows: bid.checklist.map((c) => [
              c.label,
              c.required ? "Yes" : "No",
              c.completedAt ? `Done ${formatDate(c.completedAt)}` : "Open",
            ]),
          },
          {
            key: "estimate",
            heading: "Estimate",
            kind: "kv",
            rows: approved
              ? [
                  ["Approved version", `v${approved.versionNumber}`],
                  ["Total price", formatUSD(approved.totalPrice)],
                  ["Gross margin", formatPct(approved.grossMarginPct)],
                  ["Markup", formatPct(approved.markupPct)],
                ]
              : [["Approved estimate", "None"]],
          },
          {
            key: "signatures",
            heading: "Approvals",
            kind: "signatures",
            lines: ["Estimator", "Operations / project manager", "Executive approval", "Date"],
          },
        ],
      };
    }
    case "COMPLIANCE_CHECKLIST": {
      const list = await db.complianceChecklist.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        include: { items: { orderBy: { sortOrder: "asc" } }, bid: true },
      });
      if (!list) throw new NotFoundError("Checklist");
      const p = complianceProgress(list.items);
      return {
        ...base,
        title: "Compliance Checklist",
        subtitle: list.name,
        meta: [
          ["Progress", `${p.percent}% (${p.complete}/${p.applicable})`],
          ["Required open", String(p.requiredOpen)],
          ["Verified", list.verifiedAt ? formatDate(list.verifiedAt) : "Not verified"],
        ],
        sections: [
          { key: "status", heading: "Important", kind: "paragraph", text: COMPLIANCE_DISCLAIMER },
          {
            key: "items",
            heading: "Items",
            kind: "table",
            columns: ["Type", "Requirement", "Req.", "Due", "Status"],
            rows: list.items.map((i) => [
              titleCase(i.type),
              i.label,
              i.required ? "Yes" : "No",
              formatDate(i.dueDate),
              titleCase(i.status),
            ]),
          },
        ],
        notice: COMPLIANCE_DISCLAIMER,
      };
    }
    case "CHANGE_ORDER": {
      const co = await db.changeOrder.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        include: { project: { include: { client: true } }, revisions: { orderBy: { createdAt: "asc" } } },
      });
      if (!co) throw new NotFoundError("Change order");
      return {
        ...base,
        title: `Change Order #${co.number}`,
        subtitle: `${co.project.number} ${co.project.name}`,
        meta: [
          ["Status", titleCase(co.status)],
          ["Cost impact", formatUSD(co.costImpact)],
          ["Schedule impact", `${co.scheduleImpactDays} days`],
        ],
        sections: [
          {
            key: "details",
            heading: "Details",
            kind: "kv",
            rows: [
              ["Title", co.title],
              ["Client", co.project.client?.name ?? "—"],
              ["Reason", co.reason ?? "—"],
              ["Revision", String(co.revision)],
              ["Decided", co.decidedAt ? formatDate(co.decidedAt) : "Pending"],
            ],
          },
          { key: "scope", heading: "Scope of change", kind: "paragraph", text: co.scopeDescription },
          {
            key: "impact",
            heading: "Contract impact",
            kind: "kv",
            rows: [
              ["Original contract value", formatUSD(co.project.originalContractValue)],
              ["This change order", formatUSD(co.costImpact)],
              ["Current revised contract value", formatUSD(co.project.revisedContractValue)],
              ["Schedule impact", `${co.scheduleImpactDays} calendar days`],
            ],
          },
          {
            key: "history",
            heading: "Revision history",
            kind: "table",
            columns: ["Date", "Action", "Revision"],
            rows: co.revisions.map((r) => [formatDate(r.createdAt), titleCase(r.action), String(r.revision)]),
          },
          {
            key: "signatures",
            heading: "Signatures",
            kind: "signatures",
            lines: ["Contractor — name, title, date", "Owner / contracting officer — name, title, date"],
          },
        ],
      };
    }
    case "PROJECT_STATUS_REPORT":
    case "CLOSEOUT_REPORT": {
      const p = await db.project.findFirst({
        where: { id: ref, orgId: ctx.orgId },
        include: {
          client: true,
          milestones: { orderBy: { dueDate: "asc" } },
          changeOrders: { orderBy: { number: "asc" } },
          submittals: true,
          risks: { where: { status: { not: "CLOSED" } } },
          closeout: { include: { items: { orderBy: { sortOrder: "asc" } } } },
        },
      });
      if (!p) throw new NotFoundError("Project");
      const f = await projectFinancials(p.id);
      const finRows: [string, string][] = [
        ["Original contract value", formatUSD(f.originalContractValue)],
        ["Approved change orders", formatUSD(f.approvedChangeOrders)],
        ["Revised contract value", formatUSD(f.revisedContractValue)],
        [
          "Pending change orders (not included)",
          `${formatUSD(f.pendingChangeOrderValue)} (${f.pendingChangeOrderCount})`,
        ],
        ["Revised budget", formatUSD(f.budget)],
        ["Actual cost to date", formatUSD(f.actual)],
        ["Budget variance (budget − actual)", formatUSD(f.variance)],
        ["Projected margin", `${formatUSD(f.projectedMargin)} (${formatPct(f.projectedMarginPct)})`],
      ];
      const coTable = {
        key: "changeOrders",
        heading: "Change orders",
        kind: "table" as const,
        columns: ["#", "Title", "Status", "Cost", "Days"],
        align: ["left", "left", "left", "right", "right"] as ("left" | "right")[],
        rows: p.changeOrders.map((c) => [
          String(c.number),
          c.title,
          titleCase(c.status),
          formatUSD(c.costImpact),
          String(c.scheduleImpactDays),
        ]),
      };
      const overview = {
        key: "overview",
        heading: "Overview",
        kind: "kv" as const,
        rows: [
          ["Client", p.client?.name ?? "—"],
          ["Status", titleCase(p.status)],
          ["Progress", `${p.percentComplete}%`],
          ["Start", formatDate(p.startDate)],
          ["Planned end", formatDate(p.revisedEndDate ?? p.plannedEndDate)],
        ] as [string, string][],
      };
      if (kind === "PROJECT_STATUS_REPORT") {
        return {
          ...base,
          title: "Project Status Report",
          subtitle: `${p.number} ${p.name}`,
          meta: [
            ["Status", titleCase(p.status)],
            ["Progress", `${p.percentComplete}%`],
            ["Report date", formatDate(new Date())],
          ],
          sections: [
            overview,
            { key: "financials", heading: "Financials", kind: "kv", rows: finRows },
            {
              key: "schedule",
              heading: "Milestones",
              kind: "table",
              columns: ["Milestone", "Due", "Status"],
              rows: p.milestones.map((m) => [m.name, formatDate(m.dueDate), titleCase(m.status)]),
            },
            coTable,
            {
              key: "submittals",
              heading: "Submittals",
              kind: "table",
              columns: ["No.", "Spec", "Description", "Due", "Status"],
              rows: p.submittals.map((s) => [
                s.number,
                s.specSection,
                s.description,
                formatDate(s.dueDate),
                titleCase(s.status),
              ]),
            },
            {
              key: "risks",
              heading: "Open risks & issues",
              kind: "table",
              columns: ["Type", "Title", "Severity", "Status"],
              rows: p.risks.map((r) => [r.kind, r.title, r.severity, r.status]),
            },
          ],
        };
      }
      return {
        ...base,
        title: "Project Closeout Report",
        subtitle: `${p.number} ${p.name}`,
        meta: [
          ["Status", titleCase(p.status)],
          ["Completed", formatDate(p.actualEndDate)],
          ["Report date", formatDate(new Date())],
        ],
        sections: [
          overview,
          { key: "financials", heading: "Final financials", kind: "kv", rows: finRows },
          {
            key: "checklist",
            heading: "Closeout checklist",
            kind: "table",
            columns: ["Category", "Item", "Responsible", "Completed"],
            rows: (p.closeout?.items ?? []).map((i) => [
              titleCase(i.category),
              i.label,
              i.responsibleParty ?? "—",
              i.completedAt ? formatDate(i.completedAt) : "OPEN",
            ]),
          },
          coTable,
        ],
      };
    }
  }
}
