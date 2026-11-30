import Link from "next/link";
import type { Metadata } from "next";
import { Bookmark, BookmarkCheck, Download, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { PAGE_SIZE, searchOpportunities, searchSchema } from "@/server/services/opportunities";
import { RELEVANCE_DISCLAIMER } from "@/server/opportunities/relevance";
import { daysUntil, formatDate, titleCase } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/app/primitives";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Label } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { addToPipelineAction, deleteSavedSearchAction, toggleBookmarkAction } from "./actions";
import { SaveSearchForm } from "./save-search-form";

export const metadata: Metadata = { title: "Opportunities" };

const SOURCE_LABEL: Record<string, string> = {
  SAM_GOV: "SAM.gov",
  BIDNET: "BidNet (import)",
  STATE_PORTAL: "State portal (import)",
  LOCAL_PORTAL: "Local portal (import)",
  MANUAL: "Manual",
  SAMPLE: "Sample data",
};

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { ctx } = await requireSession();
  const raw = await searchParams;
  const parsed = searchSchema.safeParse(Object.fromEntries(Object.entries(raw).filter(([, v]) => v)));
  const params = parsed.success ? parsed.data : {};
  const [result, saved, agencies] = await Promise.all([
    searchOpportunities(ctx, params),
    db.savedSearch.findMany({
      where: { orgId: ctx.orgId, userId: ctx.userId },
      orderBy: { createdAt: "desc" },
    }),
    db.opportunity.findMany({
      where: { orgId: ctx.orgId, agency: { not: null } },
      distinct: ["agency"],
      select: { agency: true },
      orderBy: { agency: "asc" },
    }),
  ]);
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams(
      Object.entries({ ...params, ...over }).filter(([, v]) => v !== undefined && v !== "") as [
        string,
        string,
      ][],
    );
    return `/app/opportunities?${p.toString()}`;
  };
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  return (
    <>
      <PageHeader
        title="Opportunities"
        description="Government contract opportunities from SAM.gov, imported portal exports, and manual entries."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/app/opportunities/sync">
                <RefreshCw /> Sources & sync
              </Link>
            </Button>
            <Button asChild variant="outline">
              <a
                href={`/api/export/opportunities?${new URLSearchParams(params as Record<string, string>).toString()}`}
              >
                <Download /> Export CSV
              </a>
            </Button>
            {can(ctx.role, "opportunity:write") ? (
              <Button asChild>
                <Link href="/app/opportunities/new">
                  <Plus /> Add manually
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <Card className="p-3">
            <form
              method="get"
              className="grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-4 xl:grid-cols-[minmax(220px,2fr)_minmax(180px,1.5fr)_88px_100px_minmax(150px,1fr)_minmax(150px,1fr)_minmax(120px,0.8fr)_auto]"
            >
              <div className="col-span-2 md:col-span-2 xl:col-span-1">
                <Label htmlFor="q">Search</Label>
                <div className="relative">
                  <Search className="text-muted-foreground pointer-events-none absolute top-2 left-2 size-4" />
                  <Input
                    id="q"
                    name="q"
                    defaultValue={params.q}
                    placeholder="Title, solicitation #, keywords"
                    className="pl-7"
                  />
                </div>
              </div>
              <div className="col-span-2 md:col-span-2 xl:col-span-1">
                <Label htmlFor="agency">Agency</Label>
                <Select id="agency" name="agency" defaultValue={params.agency ?? ""}>
                  <option value="">All agencies</option>
                  {agencies.map((a) => (
                    <option key={a.agency} value={a.agency!}>
                      {a.agency}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="state">State</Label>
                <Input
                  id="state"
                  name="state"
                  maxLength={2}
                  defaultValue={params.state}
                  placeholder="FL"
                  className="uppercase"
                />
              </div>
              <div>
                <Label htmlFor="naics">NAICS</Label>
                <Input
                  id="naics"
                  name="naics"
                  maxLength={6}
                  defaultValue={params.naics}
                  placeholder="2373"
                  inputMode="numeric"
                />
              </div>
              <div>
                <Label htmlFor="setAside">Set-aside</Label>
                <Select id="setAside" name="setAside" defaultValue={params.setAside ?? "any"}>
                  <option value="any">Any</option>
                  <option value="none">None / unrestricted</option>
                  <option value="small">Small business</option>
                  <option value="8a">8(a)</option>
                  <option value="hubzone">HUBZone</option>
                  <option value="sdvosb">SDVOSB</option>
                  <option value="wosb">WOSB / EDWOSB</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="deadline">Response due</Label>
                <Select id="deadline" name="deadline" defaultValue={params.deadline ?? "open"}>
                  <option value="open">Open (not past)</option>
                  <option value="7">Within 7 days</option>
                  <option value="14">Within 14 days</option>
                  <option value="30">Within 30 days</option>
                  <option value="60">Within 60 days</option>
                  <option value="any">Any, incl. past</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="sort">Sort</Label>
                <Select id="sort" name="sort" defaultValue={params.sort ?? "relevance"}>
                  <option value="relevance">Relevance</option>
                  <option value="deadline">Deadline</option>
                  <option value="posted">Newest</option>
                </Select>
              </div>
              <div className="col-span-2 flex items-end gap-2 md:col-span-4 xl:col-span-1">
                <Button type="submit">Search</Button>
                <Button asChild variant="ghost">
                  <Link href="/app/opportunities">Reset</Link>
                </Button>
              </div>
            </form>
          </Card>

          <Card>
            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-xs">
              <span>
                <span className="text-foreground tabular font-medium">{result.total}</span> opportunities
                {params.bookmarked ? " · bookmarked only" : ""}
              </span>
              <div className="flex items-center gap-3">
                <Link
                  href={qs({ bookmarked: params.bookmarked ? undefined : "1", page: undefined })}
                  className="hover:text-foreground hover:underline"
                >
                  {params.bookmarked ? "Show all" : "Bookmarked only"}
                </Link>
                <SaveSearchForm query={JSON.stringify(params)} />
              </div>
            </div>
            {result.items.length === 0 ? (
              <EmptyState
                icon={<Search />}
                title="No opportunities match these filters"
                description="Widen the deadline window, clear filters, or bring in new opportunities from SAM.gov or a CSV import."
                action={
                  <Button asChild variant="outline">
                    <Link href="/app/opportunities/sync">Sources & sync</Link>
                  </Button>
                }
              />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH className="w-14">Fit</TH>
                    <TH>Opportunity</TH>
                    <TH>Agency</TH>
                    <TH>NAICS · Set-aside</TH>
                    <TH>Location</TH>
                    <TH>Due</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {result.items.map((o) => {
                    const d = daysUntil(o.responseDeadline);
                    const inPipeline = o.bids[0];
                    return (
                      <TR key={o.id}>
                        <TD>
                          <span
                            title={`${o.relevance.factors.map((f) => `${f.label}: ${f.points}/${f.max}`).join("\n")}\n\n${RELEVANCE_DISCLAIMER}`}
                          >
                            <Badge
                              tone={
                                o.relevance.score >= 75
                                  ? "green"
                                  : o.relevance.score >= 50
                                    ? "amber"
                                    : "neutral"
                              }
                              className="tabular"
                            >
                              {o.relevance.score}
                            </Badge>
                          </span>
                        </TD>
                        <TD className="max-w-md min-w-[260px]">
                          <Link
                            href={`/app/opportunities/${o.id}`}
                            className="text-navy-900 text-[13.5px] leading-snug font-semibold hover:underline"
                          >
                            {o.title}
                          </Link>
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-mono">{o.solicitationNumber ?? o.externalId}</span>
                            <Badge
                              tone={
                                o.source === "SAMPLE" ? "purple" : o.source === "SAM_GOV" ? "navy" : "neutral"
                              }
                            >
                              {SOURCE_LABEL[o.source]}
                            </Badge>
                            {o.solicitationType !== "UNKNOWN" ? (
                              <Badge>
                                {titleCase(o.solicitationType)
                                  .replace("Rfp", "RFP")
                                  .replace("Rfq", "RFQ")
                                  .replace("Itb", "ITB")}
                              </Badge>
                            ) : null}
                            {o.version > 1 ? <Badge tone="orange">Amended (v{o.version})</Badge> : null}
                          </div>
                        </TD>
                        <TD className="text-xs">{o.agency ?? "—"}</TD>
                        <TD className="text-xs">
                          <div className="font-mono">{o.naicsCode ?? "—"}</div>
                          <div className="text-muted-foreground">{o.setAside ?? "None listed"}</div>
                        </TD>
                        <TD className="text-xs whitespace-nowrap">
                          {[o.popCity, o.popState].filter(Boolean).join(", ") || "—"}
                        </TD>
                        <TD className="text-xs whitespace-nowrap">
                          {formatDate(o.responseDeadline)}
                          {d !== null ? (
                            <div
                              className={
                                d < 0
                                  ? "text-muted-foreground"
                                  : d <= 7
                                    ? "text-destructive font-medium"
                                    : "text-muted-foreground"
                              }
                            >
                              {d < 0 ? "Closed" : `${d} days`}
                            </div>
                          ) : null}
                        </TD>
                        <TD className="text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <ActionButton
                              action={toggleBookmarkAction}
                              fields={{ id: o.id }}
                              variant="ghost"
                              size="icon"
                              title={o.bookmarks.length ? "Remove bookmark" : "Bookmark"}
                            >
                              {o.bookmarks.length ? <BookmarkCheck className="text-accent" /> : <Bookmark />}
                              <span className="sr-only">
                                {o.bookmarks.length ? "Remove bookmark" : "Bookmark"}
                              </span>
                            </ActionButton>
                            {inPipeline ? (
                              <Button asChild variant="outline" size="sm">
                                <Link href={`/app/bids/${inPipeline.id}`}>View bid</Link>
                              </Button>
                            ) : can(ctx.role, "bid:write") ? (
                              <ActionButton
                                action={addToPipelineAction}
                                fields={{ id: o.id }}
                                size="sm"
                                variant="outline"
                                success="Added to bid pipeline"
                                redirectTo="/app/bids/{bidId}"
                              >
                                <Plus /> Pipeline
                              </ActionButton>
                            ) : null}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            )}
            {pages > 1 ? (
              <nav
                aria-label="Pagination"
                className="flex items-center justify-between border-t px-4 py-2 text-xs"
              >
                <span className="text-muted-foreground">
                  Page {result.page} of {pages}
                </span>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={qs({ page: String(result.page - 1) })}>Previous</Link>
                    </Button>
                  ) : null}
                  {result.page < pages ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={qs({ page: String(result.page + 1) })}>Next</Link>
                    </Button>
                  ) : null}
                </div>
              </nav>
            ) : null}
          </Card>
          <p className="text-muted-foreground text-[11px]">
            {RELEVANCE_DISCLAIMER} Records labeled “Sample data” are fictional demo opportunities, not live
            SAM.gov notices.
          </p>
        </div>

        <aside className="space-y-3">
          <Card>
            <div className="border-b px-4 py-2.5 text-[13px] font-semibold">Saved searches</div>
            {saved.length === 0 ? (
              <p className="text-muted-foreground px-4 py-3 text-xs">
                Save a filter combination to reuse it. Saved searches with alerts notify you when new matches
                arrive.
              </p>
            ) : (
              <ul className="divide-y">
                {saved.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <Link
                      href={`/app/opportunities?${new URLSearchParams(s.query as Record<string, string>).toString()}`}
                      className="min-w-0 truncate text-[13px] hover:underline"
                    >
                      {s.name}
                    </Link>
                    <div className="flex items-center gap-1">
                      {s.notify ? <Badge tone="navy">Alerts</Badge> : null}
                      <ActionButton
                        action={deleteSavedSearchAction}
                        fields={{ id: s.id }}
                        variant="ghost"
                        size="icon"
                        confirm="Delete this saved search?"
                        title="Delete saved search"
                      >
                        <Trash2 />
                        <span className="sr-only">Delete</span>
                      </ActionButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="text-muted-foreground p-4 text-xs">
            <p className="text-foreground mb-1 font-medium">How relevance works</p>
            Points for NAICS (35), keywords (20), place of performance (15), PSC (10), set-aside fit (10) and
            response time (10), based on your{" "}
            <Link className="text-navy-600 hover:underline" href="/app/settings">
              capability profile
            </Link>
            . It is a prioritization aid, not an eligibility determination.
            <Dialog
              trigger={<button className="text-navy-600 mt-2 block hover:underline">Details</button>}
              title="Relevance scoring"
            >
              <p className="text-[13px]">{RELEVANCE_DISCLAIMER}</p>
            </Dialog>
          </Card>
        </aside>
      </div>
    </>
  );
}
