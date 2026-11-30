import { db } from "@/lib/db";
import { notify } from "../notifications/service";

export interface SavedQuery {
  q?: string;
  agency?: string;
  state?: string;
  naics?: string;
  setAside?: string;
  deadline?: string;
  source?: string;
}

const SET_ASIDE: Record<string, string[]> = {
  small: ["SBA", "SBP"],
  "8a": ["8A", "8AN"],
  hubzone: ["HZC", "HZS"],
  sdvosb: ["SDVOSBC", "SDVOSBS"],
  wosb: ["WOSB", "WOSBSS", "EDWOSB", "EDWOSBSS"],
};

export interface MatchableOpportunity {
  title: string;
  description: string | null;
  solicitationNumber: string | null;
  agency: string | null;
  department: string | null;
  popState: string | null;
  naicsCode: string | null;
  setAside: string | null;
  setAsideCode: string | null;
  responseDeadline: Date | null;
  source: string;
}

/** In-memory equivalent of the search filters, used to alert on newly arrived opportunities. */
export function matchesSavedSearch(o: MatchableOpportunity, q: SavedQuery, now = new Date()): boolean {
  if (q.q) {
    const hay =
      `${o.title} ${o.description ?? ""} ${o.solicitationNumber ?? ""} ${o.agency ?? ""}`.toLowerCase();
    const terms = q.q
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t && !["and", "or", "the"].includes(t));
    if (!terms.every((t) => hay.includes(t.replace(/^"|"$/g, "")))) return false;
  }
  if (q.agency && !`${o.agency ?? ""} ${o.department ?? ""}`.toLowerCase().includes(q.agency.toLowerCase()))
    return false;
  if (q.state && (o.popState ?? "") !== q.state.toUpperCase()) return false;
  if (q.naics && !(o.naicsCode ?? "").startsWith(q.naics)) return false;
  if (q.source && o.source !== q.source) return false;
  if (q.setAside === "none" && (o.setAsideCode || o.setAside)) return false;
  if (
    q.setAside &&
    q.setAside !== "any" &&
    q.setAside !== "none" &&
    !(SET_ASIDE[q.setAside] ?? []).includes(o.setAsideCode ?? "")
  )
    return false;
  if (q.deadline && q.deadline !== "any") {
    if (o.responseDeadline && o.responseDeadline < now) return false;
    if (q.deadline !== "open") {
      if (
        !o.responseDeadline ||
        o.responseDeadline.getTime() > now.getTime() + Number(q.deadline) * 86_400_000
      )
        return false;
    }
  }
  return true;
}

export async function notifySavedSearchMatches(orgId: string, opportunityIds: string[]) {
  if (!opportunityIds.length) return 0;
  const [searches, opps] = await Promise.all([
    db.savedSearch.findMany({ where: { orgId, notify: true } }),
    db.opportunity.findMany({ where: { orgId, id: { in: opportunityIds } } }),
  ]);
  let sent = 0;
  for (const s of searches) {
    const hits = opps.filter((o) => matchesSavedSearch(o, s.query as SavedQuery));
    if (!hits.length) continue;
    sent += await notify({
      orgId,
      userIds: [s.userId],
      type: "NEW_MATCHING_OPPORTUNITY",
      title: `${hits.length} new opportunit${hits.length === 1 ? "y matches" : "ies match"} “${s.name}”`,
      body: hits
        .slice(0, 5)
        .map((o) => o.title)
        .join(" · "),
      link:
        hits.length === 1
          ? `/app/opportunities/${hits[0]!.id}`
          : `/app/opportunities?${new URLSearchParams(s.query as Record<string, string>).toString()}`,
      dedupeKey: `saved-search:${s.id}:${hits
        .map((h) => h.id)
        .sort()
        .join(",")
        .slice(0, 120)}`,
    });
  }
  return sent;
}
