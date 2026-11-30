import type { OpportunitySource, SolicitationType } from "@prisma/client";

export interface OpportunityAttachment {
  url: string;
  name?: string;
}

export interface OpportunityContact {
  name?: string;
  email?: string;
  phone?: string;
  title?: string;
  type?: string;
}

/** Provider-neutral normalized opportunity. Every optional field may be absent upstream. */
export interface NormalizedOpportunity {
  source: OpportunitySource;
  externalId: string;
  solicitationNumber: string | null;
  title: string;
  agency: string | null;
  department: string | null;
  office: string | null;
  noticeType: string | null;
  solicitationType: SolicitationType;
  naicsCode: string | null;
  pscCode: string | null;
  setAside: string | null;
  setAsideCode: string | null;
  popCity: string | null;
  popState: string | null;
  popZip: string | null;
  popCountry: string | null;
  postedDate: Date | null;
  responseDeadline: Date | null;
  archiveDate: Date | null;
  active: boolean;
  description: string | null;
  descriptionUrl: string | null;
  sourceUrl: string | null;
  attachments: OpportunityAttachment[];
  contacts: OpportunityContact[];
}

export interface FetchPage {
  items: unknown[];
  totalRecords: number;
}

export interface ProviderInfo {
  source: OpportunitySource;
  name: string;
  /** "api" providers call an official API; "import" providers accept CSV/manual input only. */
  mode: "api" | "import";
  description: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    source: "SAM_GOV",
    name: "SAM.gov Contract Opportunities",
    mode: "api",
    description: "Official GSA Get Opportunities Public API (v2). Requires a SAM.gov API key.",
  },
  {
    source: "BIDNET",
    name: "BidNet Direct",
    mode: "import",
    description:
      "Import-only. BidNet does not offer BidWorks a public API; export results to CSV from your BidNet account and import them here.",
  },
  {
    source: "STATE_PORTAL",
    name: "State procurement portals (e.g. FDOT, MyFloridaMarketPlace)",
    mode: "import",
    description: "Import-only via CSV. No scraping of authenticated portals.",
  },
  {
    source: "LOCAL_PORTAL",
    name: "Local government portals (county / city)",
    mode: "import",
    description: "Import-only via CSV or manual entry.",
  },
  { source: "MANUAL", name: "Manual entry", mode: "import", description: "Opportunities entered by staff." },
];
