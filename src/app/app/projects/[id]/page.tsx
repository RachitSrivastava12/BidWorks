import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Check, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/server/session";
import { can } from "@/server/auth/rbac";
import { getProjectDetail } from "@/server/services/projects";
import { canMoveProject, PROJECT_STATUSES } from "@/server/projects/categories";
import { isSubmittalOverdue } from "@/server/submittals/workflow";
import { formatPct, formatUSD } from "@/lib/money";
import { daysUntil, formatDate, formatDateTime, requestNow, titleCase } from "@/lib/utils";
import {
  CO_TONES,
  KV,
  PageHeader,
  Progress,
  PROJECT_TONES,
  Stat,
  StatusBadge,
  SUBMITTAL_TONES,
  TabNav,
} from "@/components/app/primitives";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DocumentsList } from "@/components/app/documents-panel";
import { NewTaskButton, TaskList } from "@/components/app/tasks";
import { GenerateDocButtons } from "@/components/app/generate-doc";
import { ProjectFinancialChart } from "@/components/app/charts";
import {
  changeStatusAction,
  deleteCostAction,
  milestoneStatusAction,
  riskStatusAction,
  startCloseoutAction,
} from "../actions";
import {
  AddCloseoutItemDialog,
  BudgetLineDialog,
  ChangeOrderDialog,
  CloseoutItemDialog,
  CostDialog,
  EditProjectDialog,
  InvoiceDraftDialog,
  MilestoneDialog,
  PublishDialog,
  RiskDialog,
  SubmittalDialog,
} from "./dialogs";

export const metadata: Metadata = { title: "Project" };

const TABS = [
  "overview",
  "schedule",
  "financials",
  "change-orders",
  "submittals",
  "closeout",
  "documents",
  "risks",
] as const;

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { ctx } = await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "overview";
  const { project: p, activities, financials: f } = await getProjectDetail(ctx, id);
  const members = await db.membership.findMany({
    where: { orgId: ctx.orgId },
    include: { user: { select: { id: true, name: true } } },
  });
  const names = new Map(members.map((m) => [m.userId, m.user.name]));
  const memberList = members.map((m) => ({ id: m.userId, name: m.user.name }));
  const path = `/app/projects/${p.id}`;
  const W = can(ctx.role, "project:write");
  const next = PROJECT_STATUSES.filter((s) => canMoveProject(p.status, s));
  const endDate = p.revisedEndDate ?? p.plannedEndDate;
  const timePct =
    p.startDate && endDate && endDate > p.startDate
      ? Math.max(
          0,
          Math.min(
            100,
            ((requestNow() - p.startDate.getTime()) / (endDate.getTime() - p.startDate.getTime())) * 100,
          ),
        )
      : null;
  const spentPct = f.percentSpent ? f.percentSpent.toNumber() : null;
  const pendingCOs = p.changeOrders.filter(
    (c) => c.status === "SUBMITTED" || c.status === "UNDER_REVIEW",
  ).length;
  const overdueSubs = p.submittals.filter((s) => isSubmittalOverdue(s)).length;
  const closeoutOpen = p.closeout?.items.filter((i) => i.required && !i.completedAt).length ?? 0;
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "schedule", label: "Schedule & tasks", count: p.milestones.length },
    { key: "financials", label: "Budget & costs" },
    { key: "change-orders", label: "Change orders", count: p.changeOrders.length },
    { key: "submittals", label: "Submittals", count: p.submittals.length },
    { key: "closeout", label: "Closeout" },
    { key: "documents", label: "Documents", count: p.documents.length },
    { key: "risks", label: "Risks & issues", count: p.risks.filter((r) => r.status !== "CLOSED").length },
  ].map((t) => ({ ...t, href: `${path}?tab=${t.key}` }));
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Projects", href: "/app/projects" }, { label: p.number }]}
        title={p.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge value={p.status} map={PROJECT_TONES} />
            <span>{p.client?.name ?? "No client"}</span>
            {p.bid ? (
              <Link href={`/app/bids/${p.bid.id}`} className="text-navy-600 hover:underline">
                from bid {p.bid.solicitationNumber ?? p.bid.title.slice(0, 30)}
              </Link>
            ) : null}
            {p.isPublished ? <Badge tone="navy">On public website</Badge> : null}
          </span>
        }
        actions={
          <>
            {W ? (
              <EditProjectDialog
                members={memberList}
                v={{
                  projectId: p.id,
                  name: p.name,
                  description: p.description ?? "",
                  location: p.location ?? "",
                  percentComplete: p.percentComplete,
                  plannedEndDate: p.plannedEndDate?.toISOString().slice(0, 10) ?? "",
                  pmId: p.pmId ?? "",
                }}
              />
            ) : null}
            {can(ctx.role, "project:publish") ? (
              <PublishDialog
                v={{
                  projectId: p.id,
                  isPublished: p.isPublished,
                  publicTitle: p.publicTitle ?? p.name,
                  publicSummary: p.publicSummary ?? "",
                  publicClientLabel: p.publicClientLabel ?? "",
                  publicLocation: p.publicLocation ?? "",
                  publicYear: String(p.publicYear ?? new Date().getFullYear()),
                }}
              />
            ) : null}
            <GenerateDocButtons
              kind="PROJECT_STATUS_REPORT"
              refId={p.id}
              path={path}
              label="Status report"
              canGenerate={can(ctx.role, "document:generate")}
            />
            {W
              ? next.map((s) => (
                  <ActionButton
                    key={s}
                    action={changeStatusAction}
                    fields={{ projectId: p.id, to: s }}
                    variant={
                      PROJECT_STATUSES.indexOf(s) > PROJECT_STATUSES.indexOf(p.status) ? "default" : "ghost"
                    }
                    success={`Status: ${titleCase(s)}`}
                    confirm={
                      s === "COMPLETED" ? "Mark this project completed? This cannot be undone." : undefined
                    }
                  >
                    {PROJECT_STATUSES.indexOf(s) > PROJECT_STATUSES.indexOf(p.status) ? (
                      <>
                        {titleCase(s)} <ArrowRight />
                      </>
                    ) : (
                      `Back to ${titleCase(s).toLowerCase()}`
                    )}
                  </ActionButton>
                ))
              : null}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Original contract" value={formatUSD(f.originalContractValue, { compact: true })} />
        <Stat
          label="Revised contract"
          value={formatUSD(f.revisedContractValue, { compact: true })}
          sub={`incl. ${formatUSD(f.approvedChangeOrders, { compact: true })} approved COs`}
        />
        <Stat
          label="Budget / actual"
          value={`${formatUSD(f.actual, { compact: true })}`}
          sub={`of ${formatUSD(f.budget, { compact: true })} budget (${f.percentSpent ? `${f.percentSpent.toFixed(1)}%` : "—"})`}
          tone={
            f.percentSpent && f.percentSpent.greaterThan(100)
              ? "bad"
              : f.percentSpent && f.percentSpent.greaterThanOrEqualTo(90)
                ? "warn"
                : "default"
          }
        />
        <Stat
          label="Projected margin"
          value={formatPct(f.projectedMarginPct)}
          sub={formatUSD(f.projectedMargin, { compact: true })}
        />
        <Stat
          label="Progress"
          value={`${p.percentComplete}%`}
          sub={`Planned end ${formatDate(p.revisedEndDate ?? p.plannedEndDate)}`}
        />
        <Stat
          label="Attention"
          value={pendingCOs + overdueSubs}
          sub={`${pendingCOs} pending CO · ${overdueSubs} overdue submittal`}
          tone={pendingCOs + overdueSubs ? "warn" : "good"}
        />
      </div>
      <TabNav tabs={tabs} active={tab} />

      {tab === "overview" ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title="Project details" />
            <CardBody>
              <KV
                cols={3}
                items={[
                  ["Number", p.number],
                  [
                    "Client",
                    p.client ? (
                      <Link
                        key="c"
                        className="text-navy-600 hover:underline"
                        href={`/app/crm/${p.client.id}`}
                      >
                        {p.client.name}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Project manager", p.pmId ? names.get(p.pmId) : "Unassigned"],
                  ["Location", p.location ?? "—"],
                  ["Service line", titleCase(p.serviceLine)],
                  [
                    "Approved estimate",
                    p.estimateVersion ? (
                      <Link
                        key="e"
                        className="text-navy-600 hover:underline"
                        href={`/app/estimates/${p.estimateVersion.estimateId}?v=${p.estimateVersion.id}`}
                      >
                        v{p.estimateVersion.versionNumber} · {formatUSD(p.estimateVersion.totalPrice)}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Start", formatDate(p.startDate)],
                  ["Planned end", formatDate(p.plannedEndDate)],
                  ["Revised end (with COs)", formatDate(p.revisedEndDate)],
                ]}
              />
              {p.description ? (
                <p className="text-muted-foreground mt-4 text-[13px] whitespace-pre-wrap">{p.description}</p>
              ) : null}
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-xs">
                  <span>Progress</span>
                  <span className="tabular">{p.percentComplete}%</span>
                </div>
                <Progress value={p.percentComplete} />
              </div>
            </CardBody>
          </Card>
          <div className="space-y-5">
            <Card>
              <CardHeader
                title="Project health"
                description="Work complete vs. budget spent vs. schedule elapsed"
              />
              <CardBody className="space-y-4">
                {(
                  [
                    ["Work complete", p.percentComplete, "navy", "Reported progress"],
                    [
                      "Budget spent",
                      spentPct,
                      spentPct !== null && spentPct > 100
                        ? "red"
                        : spentPct !== null && spentPct >= 90
                          ? "orange"
                          : "navy",
                      `${formatUSD(f.actual, { compact: true })} of ${formatUSD(f.budget, { compact: true })}`,
                    ],
                    [
                      "Schedule elapsed",
                      timePct,
                      "navy",
                      endDate ? `Planned end ${formatDate(endDate)}` : "No end date set",
                    ],
                  ] as [string, number | null, "navy" | "orange" | "red", string][]
                ).map(([label, value, tone, sub]) => (
                  <div key={label}>
                    <div className="mb-1.5 flex items-baseline justify-between text-[12.5px]">
                      <span className="font-medium text-slate-700">{label}</span>
                      <span className="tabular font-semibold">
                        {value === null ? "—" : `${value.toFixed(0)}%`}
                      </span>
                    </div>
                    <Progress value={value ?? 0} tone={tone} label={label} />
                    <p className="text-muted-foreground mt-1 text-[11.5px]">{sub}</p>
                  </div>
                ))}
                {spentPct !== null && spentPct - p.percentComplete > 15 ? (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-900 ring-1 ring-amber-600/20">
                    Spending is running {Math.round(spentPct - p.percentComplete)} points ahead of reported
                    progress.
                  </p>
                ) : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Team" />
              <ul className="divide-y">
                {p.members.map((m) => (
                  <li key={m.id} className="flex justify-between px-4 py-2 text-[13px]">
                    <span>{names.get(m.userId) ?? "Former member"}</span>
                    <span className="text-muted-foreground text-xs">{m.role}</span>
                  </li>
                ))}
                {p.members.length === 0 ? (
                  <li className="text-muted-foreground px-4 py-3 text-xs">No team members assigned.</li>
                ) : null}
              </ul>
            </Card>
          </div>
          <Card className="xl:col-span-3">
            <CardHeader title="Activity timeline" />
            <ol className="max-h-[420px] divide-y overflow-y-auto">
              {activities.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col gap-1 px-4 py-2 text-[13px] sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <span>
                    <Badge className="mr-2">{titleCase(a.type)}</Badge>
                    {a.message}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {a.actorId ? names.get(a.actorId) : "System"} · {formatDateTime(a.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      ) : null}

      {tab === "schedule" ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title="Milestones" actions={W ? <MilestoneDialog projectId={p.id} /> : null} />
            <Table>
              <THead>
                <TR>
                  <TH>Milestone</TH>
                  <TH>Start</TH>
                  <TH>Due</TH>
                  <TH>Status</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {p.milestones.map((m) => {
                  const d = daysUntil(m.dueDate);
                  return (
                    <TR key={m.id}>
                      <TD className="font-medium">{m.name}</TD>
                      <TD className="text-xs">{formatDate(m.startDate)}</TD>
                      <TD
                        className={`text-xs ${m.status !== "COMPLETE" && d !== null && d < 0 ? "text-destructive font-semibold" : ""}`}
                      >
                        {formatDate(m.dueDate)}
                      </TD>
                      <TD>
                        <StatusBadge
                          value={m.status}
                          map={{ PLANNED: "neutral", IN_PROGRESS: "navy", COMPLETE: "green" }}
                        />
                      </TD>
                      <TD className="text-right">
                        {W && m.status !== "COMPLETE" ? (
                          <ActionButton
                            action={milestoneStatusAction}
                            fields={{ id: m.id, projectId: p.id, status: "COMPLETE" }}
                            size="sm"
                            variant="outline"
                            success="Milestone complete"
                          >
                            <Check /> Complete
                          </ActionButton>
                        ) : null}
                        {W && m.status === "PLANNED" ? (
                          <ActionButton
                            action={milestoneStatusAction}
                            fields={{ id: m.id, projectId: p.id, status: "IN_PROGRESS" }}
                            size="sm"
                            variant="ghost"
                          >
                            Start
                          </ActionButton>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <ScheduleBars milestones={p.milestones} start={p.startDate} />
          </Card>
          <Card>
            <CardHeader
              title="Tasks"
              actions={
                can(ctx.role, "task:write") ? (
                  <NewTaskButton links={{ projectId: p.id }} members={memberList} />
                ) : null
              }
            />
            <TaskList
              canWrite={can(ctx.role, "task:write")}
              path={path}
              tasks={p.tasks.map((t) => ({
                id: t.id,
                title: t.title,
                status: t.status,
                dueAt: t.dueAt?.toISOString() ?? null,
                assignee: t.assigneeId ? (names.get(t.assigneeId) ?? null) : null,
                overdue: t.status !== "DONE" && !!t.dueAt && t.dueAt.getTime() < requestNow(),
              }))}
            />
          </Card>
        </div>
      ) : null}

      {tab === "financials" ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader
              title="Budget vs. actual by category"
              description="Budget = estimate-derived lines + approved change orders + manual adjustments"
              actions={can(ctx.role, "cost:write") ? <BudgetLineDialog projectId={p.id} /> : null}
            />
            <Table>
              <THead>
                <TR>
                  <TH>Category</TH>
                  <TH numeric>Budget</TH>
                  <TH numeric>Actual</TH>
                  <TH numeric>Variance</TH>
                  <TH className="w-40">Spent</TH>
                </TR>
              </THead>
              <TBody>
                {f.byCategory.map((r) => {
                  const pct = r.budget.isZero()
                    ? r.actual.isZero()
                      ? 0
                      : 999
                    : r.actual.dividedBy(r.budget).times(100).toNumber();
                  return (
                    <TR key={r.category}>
                      <TD>{titleCase(r.category)}</TD>
                      <TD numeric>{formatUSD(r.budget)}</TD>
                      <TD numeric>{formatUSD(r.actual)}</TD>
                      <TD numeric className={r.variance.isNegative() ? "text-destructive font-medium" : ""}>
                        {formatUSD(r.variance)}
                      </TD>
                      <TD>
                        <div className="flex items-center gap-2">
                          <Progress
                            value={Math.min(pct, 100)}
                            tone={pct > 100 ? "red" : pct >= 90 ? "orange" : "navy"}
                          />
                          <span className="tabular w-12 text-right text-xs">
                            {pct > 998 ? "—" : `${pct.toFixed(0)}%`}
                          </span>
                        </div>
                      </TD>
                    </TR>
                  );
                })}
                <TR className="bg-muted/40 font-semibold">
                  <TD>Total</TD>
                  <TD numeric>{formatUSD(f.budget)}</TD>
                  <TD numeric>{formatUSD(f.actual)}</TD>
                  <TD numeric className={f.variance.isNegative() ? "text-destructive" : ""}>
                    {formatUSD(f.variance)}
                  </TD>
                  <TD className="text-xs">{f.percentSpent ? `${f.percentSpent.toFixed(1)}%` : "—"}</TD>
                </TR>
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardHeader
              title="Contract summary"
              actions={can(ctx.role, "accounting:request") ? <InvoiceDraftDialog projectId={p.id} /> : null}
            />
            <CardBody className="space-y-1.5 text-[13px]">
              {(
                [
                  ["Original contract", formatUSD(f.originalContractValue)],
                  ["Approved change orders", formatUSD(f.approvedChangeOrders)],
                  ["Revised contract", formatUSD(f.revisedContractValue)],
                  [
                    "Pending COs (not included)",
                    `${formatUSD(f.pendingChangeOrderValue)} (${f.pendingChangeOrderCount})`,
                  ],
                  ["Revised budget", formatUSD(f.budget)],
                  [
                    "Projected margin",
                    `${formatUSD(f.projectedMargin)} · ${formatPct(f.projectedMarginPct)}`,
                  ],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="tabular font-medium">{v}</span>
                </div>
              ))}
              <div className="h-48 pt-3">
                <ProjectFinancialChart
                  data={[
                    {
                      name: p.number,
                      label: p.name,
                      contract: f.revisedContractValue.toNumber(),
                      budget: f.budget.toNumber(),
                      actual: f.actual.toNumber(),
                    },
                  ]}
                />
              </div>
            </CardBody>
          </Card>
          <Card className="xl:col-span-3">
            <CardHeader
              title="Cost ledger"
              description="Actual costs from field entry, CSV import or QuickBooks"
              actions={
                can(ctx.role, "cost:write") ? (
                  <CostDialog
                    projectId={p.id}
                    budgetLines={p.budgetLines.map((b) => ({
                      id: b.id,
                      label: `${titleCase(b.category)} — ${b.description}`.slice(0, 80),
                      category: b.category,
                    }))}
                  />
                ) : null
              }
            />
            <Table>
              <THead>
                <TR>
                  <TH>Date</TH>
                  <TH>Category</TH>
                  <TH>Description</TH>
                  <TH>Vendor</TH>
                  <TH>Reference</TH>
                  <TH>Source</TH>
                  <TH numeric>Amount</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {p.costs.map((c) => (
                  <TR key={c.id}>
                    <TD className="text-xs whitespace-nowrap">{formatDate(c.incurredAt)}</TD>
                    <TD className="text-xs">{titleCase(c.category)}</TD>
                    <TD className="max-w-sm">{c.description}</TD>
                    <TD className="text-xs">{c.vendor ?? "—"}</TD>
                    <TD className="font-mono text-xs">{c.reference ?? "—"}</TD>
                    <TD className="text-xs">{titleCase(c.source)}</TD>
                    <TD numeric>{formatUSD(c.amount)}</TD>
                    <TD>
                      {can(ctx.role, "cost:write") ? (
                        <ActionButton
                          action={deleteCostAction}
                          fields={{ id: c.id, projectId: p.id }}
                          variant="ghost"
                          size="icon"
                          confirm="Delete this cost entry?"
                          title="Delete"
                        >
                          <Trash2 />
                          <span className="sr-only">Delete cost</span>
                        </ActionButton>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </div>
      ) : null}

      {tab === "change-orders" ? (
        <Card>
          <CardHeader
            title="Change orders"
            description="Only approved change orders change the revised contract value. Each approval is applied exactly once."
            actions={
              can(ctx.role, "changeorder:write") && p.status !== "COMPLETED" ? (
                <ChangeOrderDialog projectId={p.id} />
              ) : null
            }
          />
          {p.changeOrders.length === 0 ? (
            <p className="text-muted-foreground px-4 py-8 text-center text-xs">No change orders.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>#</TH>
                  <TH>Title</TH>
                  <TH>Status</TH>
                  <TH numeric>Contract impact</TH>
                  <TH numeric>Budget impact</TH>
                  <TH numeric>Days</TH>
                  <TH>Rev.</TH>
                  <TH>Updated</TH>
                </TR>
              </THead>
              <TBody>
                {p.changeOrders.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-mono">{c.number}</TD>
                    <TD>
                      <Link href={`${path}/change-orders/${c.id}`} className="font-medium hover:underline">
                        {c.title}
                      </Link>
                    </TD>
                    <TD>
                      <StatusBadge value={c.status} map={CO_TONES} />
                    </TD>
                    <TD numeric>{formatUSD(c.costImpact)}</TD>
                    <TD numeric>{formatUSD(c.budgetImpact)}</TD>
                    <TD numeric>{c.scheduleImpactDays}</TD>
                    <TD className="text-xs">{c.revision}</TD>
                    <TD className="text-xs">{formatDate(c.updatedAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      ) : null}

      {tab === "submittals" ? (
        <Card>
          <CardHeader
            title="Submittal register"
            actions={
              can(ctx.role, "submittal:write") ? (
                <SubmittalDialog
                  projectId={p.id}
                  nextNumber={String(p.submittals.length + 1).padStart(3, "0")}
                />
              ) : null
            }
          />
          {p.submittals.length === 0 ? (
            <p className="text-muted-foreground px-4 py-8 text-center text-xs">No submittals.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>No.</TH>
                  <TH>Spec section</TH>
                  <TH>Description</TH>
                  <TH>Responsible</TH>
                  <TH>Due</TH>
                  <TH>Submitted</TH>
                  <TH>Rev.</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {p.submittals.map((s) => (
                  <TR key={s.id}>
                    <TD className="font-mono">{s.number}</TD>
                    <TD className="font-mono text-xs">{s.specSection}</TD>
                    <TD>
                      <Link href={`${path}/submittals/${s.id}`} className="font-medium hover:underline">
                        {s.description}
                      </Link>
                      {s.reviewerComments ? (
                        <div className="text-muted-foreground text-xs">“{s.reviewerComments}”</div>
                      ) : null}
                    </TD>
                    <TD className="text-xs">{s.responsibleParty}</TD>
                    <TD className="text-xs whitespace-nowrap">
                      {formatDate(s.dueDate)}{" "}
                      {isSubmittalOverdue(s) ? <Badge tone="red">Overdue</Badge> : null}
                    </TD>
                    <TD className="text-xs">{formatDate(s.submittedDate)}</TD>
                    <TD className="text-xs">{s.currentRevision}</TD>
                    <TD>
                      <StatusBadge value={s.status} map={SUBMITTAL_TONES} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      ) : null}

      {tab === "closeout" ? (
        <CloseoutTab
          p={p}
          orgId={ctx.orgId}
          canWrite={can(ctx.role, "closeout:write")}
          canGen={can(ctx.role, "document:generate")}
          path={path}
          open={closeoutOpen}
        />
      ) : null}

      {tab === "documents" ? (
        <Card>
          <CardHeader title="Project documents" description="Includes documents carried over from the bid" />
          <DocumentsList
            docs={p.documents}
            links={{ projectId: p.id }}
            path={path}
            canWrite={can(ctx.role, "document:write")}
            defaultCategory="CONTRACT"
          />
        </Card>
      ) : null}

      {tab === "risks" ? (
        <Card>
          <CardHeader title="Risks & issues" actions={W ? <RiskDialog projectId={p.id} /> : null} />
          <Table>
            <THead>
              <TR>
                <TH>Type</TH>
                <TH>Title</TH>
                <TH>Severity</TH>
                <TH>Mitigation</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {p.risks.map((r) => (
                <TR key={r.id}>
                  <TD>
                    <Badge tone={r.kind === "ISSUE" ? "orange" : "neutral"}>{titleCase(r.kind)}</Badge>
                  </TD>
                  <TD>
                    <div className="font-medium">{r.title}</div>
                    {r.description ? (
                      <div className="text-muted-foreground text-xs">{r.description}</div>
                    ) : null}
                  </TD>
                  <TD>
                    <Badge
                      tone={r.severity === "HIGH" ? "red" : r.severity === "MEDIUM" ? "amber" : "neutral"}
                    >
                      {titleCase(r.severity)}
                    </Badge>
                  </TD>
                  <TD className="max-w-sm text-xs">{r.mitigation ?? "—"}</TD>
                  <TD className="text-xs">{titleCase(r.status)}</TD>
                  <TD className="text-right whitespace-nowrap">
                    {W && r.status !== "CLOSED" ? (
                      <>
                        {r.status === "OPEN" ? (
                          <ActionButton
                            action={riskStatusAction}
                            fields={{ id: r.id, projectId: p.id, status: "MITIGATING" }}
                            size="sm"
                            variant="ghost"
                          >
                            Mitigating
                          </ActionButton>
                        ) : null}
                        <ActionButton
                          action={riskStatusAction}
                          fields={{ id: r.id, projectId: p.id, status: "CLOSED" }}
                          size="sm"
                          variant="outline"
                        >
                          Close
                        </ActionButton>
                      </>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}

function ScheduleBars({
  milestones,
  start,
}: {
  milestones: { id: string; name: string; startDate: Date | null; dueDate: Date; status: string }[];
  start: Date | null;
}) {
  if (!milestones.length) return null;
  const s0 = Math.min(
    start?.getTime() ?? Infinity,
    ...milestones.map((m) => (m.startDate ?? m.dueDate).getTime()),
  );
  const s1 = Math.max(...milestones.map((m) => m.dueDate.getTime()));
  const span = Math.max(1, s1 - s0);
  const now = requestNow();
  const nowPct = ((now - s0) / span) * 100;
  return (
    <div className="border-t px-4 py-3" aria-label="Schedule timeline">
      <div className="relative space-y-1.5">
        {nowPct >= 0 && nowPct <= 100 ? (
          <div
            className="bg-accent absolute inset-y-0 w-px"
            style={{ left: `calc(10rem + (100% - 10rem) * ${nowPct / 100})` }}
            title="Today"
          />
        ) : null}
        {milestones.map((m, i) => {
          const from =
            (((m.startDate ?? milestones[i - 1]?.dueDate ?? start ?? m.dueDate).getTime() - s0) / span) * 100;
          const to = ((m.dueDate.getTime() - s0) / span) * 100;
          return (
            <div key={m.id} className="grid grid-cols-[10rem_1fr] items-center gap-0 text-[11px]">
              <span className="text-muted-foreground truncate pr-2">{m.name}</span>
              <div className="bg-muted relative h-3 rounded">
                <div
                  className={`absolute h-3 rounded ${m.status === "COMPLETE" ? "bg-green-600/70" : m.status === "IN_PROGRESS" ? "bg-navy-600" : "bg-slate-400"}`}
                  style={{
                    left: `${Math.max(0, Math.min(from, to))}%`,
                    width: `${Math.max(1.5, to - Math.min(from, to))}%`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

async function CloseoutTab({
  p,
  orgId,
  canWrite,
  canGen,
  path,
  open,
}: {
  p: Awaited<ReturnType<typeof getProjectDetail>>["project"];
  orgId: string;
  canWrite: boolean;
  canGen: boolean;
  path: string;
  open: number;
}) {
  const templates = await db.checklistTemplate.findMany({
    where: { orgId, kind: "CLOSEOUT" },
    select: { id: true, name: true },
  });
  if (!p.closeout) {
    return (
      <Card>
        <CardHeader title="Project closeout" />
        <CardBody>
          <p className="text-muted-foreground mb-3 text-[13px]">
            The closeout checklist is created automatically when the project enters Closeout. You can also
            start it early.
          </p>
          {canWrite ? (
            <ActionButton
              action={startCloseoutAction}
              fields={{ projectId: p.id, ...(templates[0] ? { templateId: templates[0].id } : {}) }}
              success="Closeout checklist created"
            >
              Start closeout checklist{templates[0] ? ` (${templates[0].name})` : ""}
            </ActionButton>
          ) : null}
        </CardBody>
      </Card>
    );
  }
  const items = p.closeout.items;
  const done = items.filter((i) => i.completedAt).length;
  const docs = p.documents.map((d) => ({ id: d.id, name: d.name }));
  return (
    <Card>
      <CardHeader
        title="Closeout checklist"
        description={`${done} of ${items.length} complete · ${open} required item(s) open${p.closeout.completedAt ? ` · completed ${formatDate(p.closeout.completedAt)}` : ""}`}
        actions={
          <>
            {canWrite ? <AddCloseoutItemDialog projectId={p.id} /> : null}
            <GenerateDocButtons
              kind="CLOSEOUT_REPORT"
              refId={p.id}
              path={path}
              label="Closeout report"
              canGenerate={canGen}
            />
          </>
        }
      />
      <div className="px-4 pt-3">
        <Progress value={items.length ? (done / items.length) * 100 : 0} tone={open ? "navy" : "green"} />
      </div>
      <Table>
        <THead>
          <TR>
            <TH>Category</TH>
            <TH>Requirement</TH>
            <TH>Responsible</TH>
            <TH>Due</TH>
            <TH>Evidence</TH>
            <TH>Status</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {items.map((i) => {
            const evidence = p.documents.find((d) => d.id === i.evidenceDocumentId);
            return (
              <TR key={i.id}>
                <TD className="text-xs">{titleCase(i.category)}</TD>
                <TD>
                  {i.label}{" "}
                  {i.required ? null : <span className="text-muted-foreground text-[11px]">(optional)</span>}
                  {i.notes ? <div className="text-muted-foreground text-xs">{i.notes}</div> : null}
                </TD>
                <TD className="text-xs">{i.responsibleParty ?? "—"}</TD>
                <TD className="text-xs whitespace-nowrap">{formatDate(i.dueDate)}</TD>
                <TD className="text-xs">
                  {evidence ? (
                    <a
                      className="text-navy-600 hover:underline"
                      href={`/api/files/${evidence.versions[0]?.id}`}
                    >
                      {evidence.name}
                    </a>
                  ) : (
                    "—"
                  )}
                </TD>
                <TD>
                  {i.completedAt ? (
                    <Badge tone="green">Complete</Badge>
                  ) : (
                    <Badge tone={i.dueDate && i.dueDate < new Date() ? "red" : "neutral"}>Open</Badge>
                  )}
                </TD>
                <TD className="text-right">
                  {canWrite ? (
                    <CloseoutItemDialog
                      projectId={p.id}
                      docs={docs}
                      item={{
                        id: i.id,
                        label: i.label,
                        complete: Boolean(i.completedAt),
                        responsibleParty: i.responsibleParty ?? "",
                        dueDate: i.dueDate?.toISOString().slice(0, 10) ?? "",
                        notes: i.notes ?? "",
                        evidenceDocumentId: i.evidenceDocumentId ?? "",
                      }}
                    />
                  ) : null}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </Card>
  );
}
