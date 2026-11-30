import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/server/context";
import { csvResponse, withCtx } from "@/server/route";
import { analyticsCsv, parseRange } from "@/server/services/analytics";
import { searchOpportunities, searchSchema } from "@/server/services/opportunities";
import { audit } from "@/server/audit";

export const dynamic = "force-dynamic";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : "");

async function companies(ctx: Ctx, types: ("AGENCY" | "COMMERCIAL_CLIENT" | "SUBCONTRACTOR" | "SUPPLIER")[]) {
  const rows = await db.company.findMany({
    where: { orgId: ctx.orgId, type: { in: types } },
    orderBy: { name: "asc" },
  });
  return toCsv(
    rows.map((c) => ({
      type: c.type === "COMMERCIAL_CLIENT" ? "commercial" : c.type.toLowerCase(),
      name: c.name,
      governmentLevel: c.governmentLevel,
      email: c.email,
      phone: c.phone,
      website: c.website,
      addressLine1: c.addressLine1,
      city: c.city,
      state: c.state,
      postalCode: c.postalCode,
      uei: c.uei,
      trades: c.trades.join("; "),
      notes: c.notes,
    })),
    [
      "type",
      "name",
      "governmentLevel",
      "email",
      "phone",
      "website",
      "addressLine1",
      "city",
      "state",
      "postalCode",
      "uei",
      "trades",
      "notes",
    ],
  );
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ entity: string }> }) {
  const { entity } = await params;
  return withCtx(async (ctx) => {
    const stamp = new Date().toISOString().slice(0, 10);
    let csv: string;
    switch (entity) {
      case "opportunities": {
        const sp = searchSchema.safeParse(
          Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v)),
        );
        const all = [];
        for (let page = 1; page <= 40; page++) {
          const r = await searchOpportunities(ctx, { ...(sp.success ? sp.data : {}), page });
          all.push(...r.items);
          if (all.length >= r.total || !r.items.length) break;
        }
        csv = toCsv(
          all.map((o) => ({
            source: o.source,
            externalId: o.externalId,
            solicitationNumber: o.solicitationNumber,
            title: o.title,
            agency: o.agency,
            department: o.department,
            office: o.office,
            noticeType: o.noticeType,
            solicitationType: o.solicitationType,
            naicsCode: o.naicsCode,
            pscCode: o.pscCode,
            setAside: o.setAside,
            popCity: o.popCity,
            popState: o.popState,
            popZip: o.popZip,
            postedDate: iso(o.postedDate),
            responseDeadline: iso(o.responseDeadline),
            relevance: o.relevance.score,
            sourceUrl: o.sourceUrl,
            lastSyncedAt: iso(o.lastSyncedAt),
          })),
        );
        break;
      }
      case "clients":
        csv = await companies(ctx, ["AGENCY", "COMMERCIAL_CLIENT"]);
        break;
      case "subcontractors":
        csv = await companies(ctx, ["SUBCONTRACTOR"]);
        break;
      case "suppliers":
        csv = await companies(ctx, ["SUPPLIER"]);
        break;
      case "contacts": {
        const rows = await db.contact.findMany({
          where: { orgId: ctx.orgId },
          include: { company: true },
          orderBy: { lastName: "asc" },
        });
        csv = toCsv(
          rows.map((c) => ({
            firstName: c.firstName,
            lastName: c.lastName,
            title: c.title,
            email: c.email,
            phone: c.phone,
            company: c.company?.name ?? "",
          })),
          ["firstName", "lastName", "title", "email", "phone", "company"],
        );
        break;
      }
      case "cost-codes": {
        const rows = await db.costCode.findMany({ where: { orgId: ctx.orgId }, orderBy: { code: "asc" } });
        csv = toCsv(
          rows.map((c) => ({
            code: c.code,
            description: c.description,
            category: c.category,
            unit: c.defaultUnit,
            unitCost: c.defaultUnitCost.toString(),
          })),
          ["code", "description", "category", "unit", "unitCost"],
        );
        break;
      }
      case "bids": {
        const rows = await db.bid.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" } });
        csv = toCsv(
          rows.map((b) => ({
            title: b.title,
            solicitationNumber: b.solicitationNumber,
            agency: b.agencyName,
            serviceLine: b.serviceLine,
            stage: b.stage,
            outcome:
              b.stage === "AWARDED"
                ? "awarded"
                : b.stage === "LOST"
                  ? "lost"
                  : b.stage === "NO_BID"
                    ? "no-bid"
                    : b.stage.toLowerCase(),
            bidValue: b.bidValue?.toString() ?? "",
            awardAmount: b.awardAmount?.toString() ?? "",
            expectedMarginPct: b.expectedMarginPct?.toString() ?? "",
            dueAt: iso(b.dueAt),
            submittedDate: iso(b.submittedAt),
            decisionDate: iso(b.closedAt),
            reason: b.winLossReason ?? b.decisionReason ?? "",
            historical: b.isHistorical,
          })),
        );
        break;
      }
      case "project-costs": {
        assertCan(ctx, "analytics:export");
        const rows = await db.projectCost.findMany({
          where: { project: { orgId: ctx.orgId } },
          include: { project: { select: { number: true } } },
          orderBy: { incurredAt: "desc" },
        });
        csv = toCsv(
          rows.map((c) => ({
            projectNumber: c.project.number,
            date: c.incurredAt.toISOString().slice(0, 10),
            category: c.category,
            description: c.description,
            amount: c.amount.toString(),
            vendor: c.vendor,
            reference: c.reference,
            source: c.source,
          })),
          ["projectNumber", "date", "category", "description", "amount", "vendor", "reference", "source"],
        );
        break;
      }
      case "analytics":
        csv = await analyticsCsv(
          ctx,
          parseRange(
            req.nextUrl.searchParams.get("from") ?? undefined,
            req.nextUrl.searchParams.get("to") ?? undefined,
          ),
        );
        break;
      default:
        throw new NotFoundError("Export");
    }
    await audit(ctx, "data.exported", "Export", null, { entity });
    return csvResponse(csv, `bidworks-${entity}-${stamp}.csv`);
  });
}
