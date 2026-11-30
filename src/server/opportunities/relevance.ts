/**
 * Explainable relevance score (0–100) of an opportunity against the organization's self-declared
 * capability profile. This is a prioritization aid only: it does NOT determine legal eligibility,
 * set-aside qualification, or responsibility — those must be verified against the solicitation.
 */
export interface CapabilityProfile {
  naicsCodes: string[];
  pscCodes: string[];
  keywords: string[];
  serviceStates: string[];
  socioEconomicStatuses: string[];
}

export interface ScoreInput {
  title: string;
  description?: string | null;
  naicsCode?: string | null;
  pscCode?: string | null;
  popState?: string | null;
  setAside?: string | null;
  setAsideCode?: string | null;
  responseDeadline?: Date | null;
}

export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export const RELEVANCE_DISCLAIMER =
  "Relevance is an internal prioritization score based on your capability profile. It does not determine eligibility; verify all requirements against the solicitation.";

const SET_ASIDE_MAP: Record<string, string[]> = {
  SBA: ["SMALL_BUSINESS"],
  SBP: ["SMALL_BUSINESS"],
  "8A": ["8A"],
  "8AN": ["8A"],
  HZC: ["HUBZONE"],
  HZS: ["HUBZONE"],
  SDVOSBC: ["SDVOSB"],
  SDVOSBS: ["SDVOSB"],
  WOSB: ["WOSB"],
  WOSBSS: ["WOSB"],
  EDWOSB: ["EDWOSB"],
  EDWOSBSS: ["EDWOSB"],
  VSA: ["VOSB"],
  VSS: ["VOSB"],
};

export function scoreOpportunity(
  o: ScoreInput,
  p: CapabilityProfile,
  now = new Date(),
): { score: number; factors: ScoreFactor[] } {
  const factors: ScoreFactor[] = [];
  const naics = o.naicsCode ?? "";
  // NAICS (35)
  if (naics && p.naicsCodes.includes(naics))
    factors.push({
      key: "naics",
      label: "NAICS code",
      points: 35,
      max: 35,
      detail: `${naics} is in your NAICS list`,
    });
  else if (naics && p.naicsCodes.some((c) => c.slice(0, 4) === naics.slice(0, 4)))
    factors.push({
      key: "naics",
      label: "NAICS code",
      points: 20,
      max: 35,
      detail: `${naics} shares an industry group (${naics.slice(0, 4)}) with your NAICS list`,
    });
  else
    factors.push({
      key: "naics",
      label: "NAICS code",
      points: 0,
      max: 35,
      detail: naics ? `${naics} is not in your NAICS list` : "No NAICS code provided",
    });
  // PSC (10)
  const psc = o.pscCode ?? "";
  const pscHit = psc && p.pscCodes.some((c) => psc.toUpperCase().startsWith(c.toUpperCase()));
  factors.push({
    key: "psc",
    label: "Product/service code",
    points: pscHit ? 10 : 0,
    max: 10,
    detail: psc
      ? pscHit
        ? `${psc} matches your PSC codes`
        : `${psc} not in your PSC codes`
      : "No PSC provided",
  });
  // Keywords (20) — 5 points per distinct keyword hit
  const hay = `${o.title} ${o.description ?? ""}`.toLowerCase();
  const hits = p.keywords.filter((k) => k && hay.includes(k.toLowerCase()));
  factors.push({
    key: "keywords",
    label: "Keyword match",
    points: Math.min(20, hits.length * 5),
    max: 20,
    detail: hits.length ? `Matched: ${hits.slice(0, 6).join(", ")}` : "No capability keywords found",
  });
  // Location (15)
  const inArea = !!o.popState && p.serviceStates.includes(o.popState);
  factors.push({
    key: "location",
    label: "Place of performance",
    points: inArea ? 15 : 0,
    max: 15,
    detail: o.popState
      ? inArea
        ? `${o.popState} is in your service area`
        : `${o.popState} is outside your service area`
      : "Place of performance not specified",
  });
  // Set-aside (10): unrestricted → 5, matches self-declared status → 10
  const code = (o.setAsideCode ?? "").toUpperCase();
  const needed = SET_ASIDE_MAP[code];
  let saPoints = 0;
  let saDetail = "Unrestricted / full and open (no set-aside listed)";
  if (!code && !o.setAside) saPoints = 5;
  else if (needed && needed.some((n) => p.socioEconomicStatuses.includes(n))) {
    saPoints = 10;
    saDetail = `${o.setAside ?? code} matches a self-declared status (verify eligibility)`;
  } else saDetail = `${o.setAside ?? code} does not match your self-declared statuses`;
  factors.push({ key: "setAside", label: "Set-aside", points: saPoints, max: 10, detail: saDetail });
  // Time to respond (10)
  let tPoints = 0;
  let tDetail = "No response deadline provided";
  if (o.responseDeadline) {
    const days = Math.floor((o.responseDeadline.getTime() - now.getTime()) / 86_400_000);
    if (days < 0) tDetail = "Response deadline has passed";
    else if (days >= 14) [tPoints, tDetail] = [10, `${days} days to respond`];
    else if (days >= 7) [tPoints, tDetail] = [6, `${days} days to respond (tight)`];
    else [tPoints, tDetail] = [2, `${days} days to respond (very tight)`];
  }
  factors.push({ key: "time", label: "Time to respond", points: tPoints, max: 10, detail: tDetail });
  const score = factors.reduce((s, f) => s + f.points, 0);
  return { score: Math.max(0, Math.min(100, score)), factors };
}
