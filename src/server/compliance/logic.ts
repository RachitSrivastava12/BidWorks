import { z } from "zod";
import type { CloseoutCategory, ComplianceItemType, ComplianceStatus, Jurisdiction } from "@prisma/client";

export const COMPLIANCE_DISCLAIMER =
  "Compliance checklists are working aids. Every requirement must be verified against the actual solicitation, its amendments and applicable regulations by authorized personnel. BidWorks does not certify compliance.";

export const complianceTemplateItems = z
  .array(
    z.object({
      type: z.enum([
        "DOCUMENT",
        "CERTIFICATION",
        "INSURANCE",
        "BONDING",
        "REGISTRATION",
        "SUBMISSION",
        "OTHER",
      ]),
      label: z.string().min(1).max(300),
      description: z.string().max(2000).optional(),
      required: z.boolean().default(true),
      offsetDays: z.number().int().min(-365).max(0).optional(), // due N days before the bid deadline
    }),
  )
  .min(1)
  .max(200);
export type ComplianceTemplateItem = z.infer<typeof complianceTemplateItems>[number];

export const closeoutTemplateItems = z
  .array(
    z.object({
      category: z.enum([
        "PUNCH_LIST",
        "FINAL_INSPECTION",
        "AS_BUILTS",
        "WARRANTY",
        "FINAL_INVOICE",
        "RELEASES",
        "ACCEPTANCE",
        "FINAL_REPORT",
        "OTHER",
      ]),
      label: z.string().min(1).max(300),
      required: z.boolean().default(true),
      responsibleParty: z.string().max(200).optional(),
      offsetDays: z.number().int().min(0).max(365).optional(),
    }),
  )
  .min(1)
  .max(200);

export interface ChecklistItemState {
  required: boolean;
  status: ComplianceStatus;
  dueDate: Date | null;
}

/** Progress and readiness of a compliance checklist. N/A items count as satisfied. */
export function complianceProgress(items: ChecklistItemState[], now = new Date()) {
  const applicable = items.filter((i) => i.status !== "NOT_APPLICABLE");
  const complete = applicable.filter((i) => i.status === "COMPLETE").length;
  const requiredOpen = items.filter(
    (i) => i.required && i.status !== "COMPLETE" && i.status !== "NOT_APPLICABLE",
  );
  const overdue = requiredOpen.filter((i) => i.dueDate && i.dueDate < now).length;
  const dueSoon = requiredOpen.filter(
    (i) => i.dueDate && i.dueDate >= now && i.dueDate.getTime() - now.getTime() <= 3 * 86_400_000,
  ).length;
  return {
    total: items.length,
    applicable: applicable.length,
    complete,
    percent: applicable.length ? Math.round((complete / applicable.length) * 100) : 100,
    requiredOpen: requiredOpen.length,
    overdue,
    dueSoon,
    ready: requiredOpen.length === 0,
  };
}

/** Compute item due dates relative to a bid deadline. */
export function dueFromOffset(
  deadline: Date | null | undefined,
  offsetDays: number | undefined,
): Date | null {
  if (!deadline || offsetDays === undefined) return null;
  return new Date(deadline.getTime() + offsetDays * 86_400_000);
}

export const DEFAULT_COMPLIANCE_TEMPLATES: {
  name: string;
  jurisdiction: Jurisdiction;
  description: string;
  items: {
    type: ComplianceItemType;
    label: string;
    description?: string;
    required: boolean;
    offsetDays?: number;
  }[];
}[] = [
  {
    name: "Federal construction (FAR-based) — example",
    jurisdiction: "FEDERAL",
    description:
      "Example checklist for federal construction solicitations. Edit to match the actual solicitation (Section L/M, SF 1442, clauses).",
    items: [
      {
        type: "REGISTRATION",
        label: "SAM.gov registration active through award date",
        required: true,
        offsetDays: -10,
      },
      {
        type: "REGISTRATION",
        label: "Representations & certifications current in SAM (FAR 52.204-8)",
        required: true,
        offsetDays: -10,
      },
      {
        type: "DOCUMENT",
        label: "Solicitation form completed and signed (e.g. SF 1442) — confirm form named in solicitation",
        required: true,
        offsetDays: -1,
      },
      { type: "DOCUMENT", label: "All amendments acknowledged", required: true, offsetDays: -1 },
      {
        type: "BONDING",
        label: "Bid guarantee (e.g. SF 24 bid bond) if required — typically 20% of bid price",
        required: true,
        offsetDays: -3,
      },
      {
        type: "BONDING",
        label: "Surety capacity confirmed for performance & payment bonds (Miller Act)",
        required: true,
        offsetDays: -5,
      },
      {
        type: "INSURANCE",
        label: "Insurance coverages meet solicitation minimums",
        required: true,
        offsetDays: -5,
      },
      {
        type: "CERTIFICATION",
        label: "Set-aside / socio-economic status verified for this solicitation (if applicable)",
        required: false,
        offsetDays: -7,
      },
      {
        type: "DOCUMENT",
        label: "Past performance references prepared per instructions",
        required: true,
        offsetDays: -5,
      },
      {
        type: "DOCUMENT",
        label: "Subcontracting plan (if required by solicitation)",
        required: false,
        offsetDays: -5,
      },
      {
        type: "SUBMISSION",
        label: "Submission method, address/portal and deadline confirmed (time zone!)",
        required: true,
        offsetDays: -2,
      },
      {
        type: "SUBMISSION",
        label: "Final package QA review by second person",
        required: true,
        offsetDays: -1,
      },
    ],
  },
  {
    name: "State DOT (e.g. FDOT) — example",
    jurisdiction: "STATE",
    description:
      "Example state DOT checklist. Prequalification and DBE rules vary by state — verify against the bid documents.",
    items: [
      {
        type: "REGISTRATION",
        label: "Contractor prequalification current for required work classes",
        required: true,
        offsetDays: -14,
      },
      { type: "REGISTRATION", label: "State vendor registration active", required: true, offsetDays: -10 },
      {
        type: "DOCUMENT",
        label: "Bid proposal / bid blank completed via required system",
        required: true,
        offsetDays: -1,
      },
      {
        type: "BONDING",
        label: "Proposal guaranty (bid bond) per specifications",
        required: true,
        offsetDays: -3,
      },
      {
        type: "CERTIFICATION",
        label: "DBE participation / good-faith-effort documentation (if goal set)",
        required: false,
        offsetDays: -3,
      },
      { type: "DOCUMENT", label: "Addenda acknowledged", required: true, offsetDays: -1 },
      {
        type: "INSURANCE",
        label: "Insurance certificate requirements reviewed",
        required: true,
        offsetDays: -5,
      },
      {
        type: "SUBMISSION",
        label: "Electronic bid submission tested before deadline",
        required: true,
        offsetDays: -1,
      },
    ],
  },
  {
    name: "Local government (county / city) — example",
    jurisdiction: "LOCAL",
    description:
      "Example checklist for county or municipal ITBs. Local preference, licensing and affidavit requirements vary.",
    items: [
      {
        type: "REGISTRATION",
        label: "Vendor registration with the county/city procurement office",
        required: true,
        offsetDays: -7,
      },
      {
        type: "CERTIFICATION",
        label: "Required local contractor license / certificate of competency",
        required: true,
        offsetDays: -7,
      },
      {
        type: "DOCUMENT",
        label: "Required affidavits and forms (as listed in the ITB) signed and notarized if required",
        required: true,
        offsetDays: -2,
      },
      { type: "BONDING", label: "Bid bond / cashier's check if required", required: true, offsetDays: -3 },
      {
        type: "CERTIFICATION",
        label: "Small/local business program participation forms (if applicable)",
        required: false,
        offsetDays: -3,
      },
      {
        type: "INSURANCE",
        label: "Insurance requirements reviewed with agent",
        required: true,
        offsetDays: -5,
      },
      {
        type: "SUBMISSION",
        label: "Sealed bid delivery or e-procurement upload confirmed",
        required: true,
        offsetDays: -1,
      },
    ],
  },
];

export const DEFAULT_CLOSEOUT_ITEMS: {
  category: CloseoutCategory;
  label: string;
  required: boolean;
  responsibleParty?: string;
  offsetDays?: number;
}[] = [
  {
    category: "PUNCH_LIST",
    label: "Punch list items completed and verified",
    required: true,
    responsibleParty: "Superintendent",
    offsetDays: 14,
  },
  {
    category: "FINAL_INSPECTION",
    label: "Final inspection passed with owner / contracting officer",
    required: true,
    responsibleParty: "Project manager",
    offsetDays: 21,
  },
  {
    category: "AS_BUILTS",
    label: "As-built / record drawings submitted",
    required: true,
    responsibleParty: "Project engineer",
    offsetDays: 30,
  },
  {
    category: "WARRANTY",
    label: "Warranty documents and O&M manuals delivered",
    required: true,
    responsibleParty: "Project engineer",
    offsetDays: 30,
  },
  {
    category: "RELEASES",
    label: "Subcontractor and supplier lien releases / releases of claims collected",
    required: true,
    responsibleParty: "Project manager",
    offsetDays: 30,
  },
  {
    category: "FINAL_INVOICE",
    label: "Final pay application / invoice submitted",
    required: true,
    responsibleParty: "Finance",
    offsetDays: 35,
  },
  {
    category: "ACCEPTANCE",
    label: "Owner final acceptance documented",
    required: true,
    responsibleParty: "Project manager",
    offsetDays: 45,
  },
  {
    category: "FINAL_REPORT",
    label: "Final project report generated and filed",
    required: true,
    responsibleParty: "Project manager",
    offsetDays: 45,
  },
];
