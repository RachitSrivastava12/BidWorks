"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { saveRuleAction } from "./actions";

type Action =
  | { type: "notify"; roles: string[]; includeOwner: boolean; title?: string }
  | { type: "email"; to: string; subject: string; body: string }
  | { type: "task"; title: string; assignTo: "owner" | "none"; dueInDays: number }
  | { type: "webhook"; endpointId: string }
  | { type: "document"; kind: string };

const ROLES = ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE", "VIEWER"];
const DOC_KINDS = ["PROJECT_STATUS_REPORT", "CHANGE_ORDER", "BID_COVER_SHEET", "INTERNAL_BID_FORM"];
const lbl = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

export interface RuleValues {
  id?: string;
  name: string;
  description: string;
  trigger: string;
  conditions: { minScore?: number; daysBefore?: number; agencyContains?: string; minAmount?: number };
  actions: Action[];
}

export function RuleBuilder({
  triggers,
  webhooks,
  values,
  onDone,
}: {
  triggers: { key: string; label: string; description: string }[];
  webhooks: { id: string; name: string }[];
  values?: RuleValues;
  onDone?: () => void;
}) {
  const [trigger, setTrigger] = useState(values?.trigger ?? triggers[0]!.key);
  const [cond, setCond] = useState(values?.conditions ?? {});
  const [actions, setActions] = useState<Action[]>(
    values?.actions ?? [{ type: "notify", roles: ["ADMIN"], includeOwner: true }],
  );
  const upd = (i: number, a: Action) => setActions((xs) => xs.map((x, j) => (j === i ? a : x)));
  const cleanCond = Object.fromEntries(
    Object.entries(cond).filter(([, v]) => v !== undefined && v !== "" && !Number.isNaN(v)),
  );
  const showScore = trigger === "NEW_MATCHING_OPPORTUNITY";
  const showDays = ["BID_DEADLINE_APPROACHING", "MILESTONE_APPROACHING", "CERTIFICATION_EXPIRING"].includes(
    trigger,
  );
  const showAgency = [
    "NEW_MATCHING_OPPORTUNITY",
    "BID_DEADLINE_APPROACHING",
    "BID_AWARDED",
    "BID_LOST",
  ].includes(trigger);
  const showAmount = [
    "BID_AWARDED",
    "BID_LOST",
    "CHANGE_ORDER_APPROVED",
    "BUDGET_THRESHOLD_EXCEEDED",
  ].includes(trigger);
  return (
    <ActionForm
      action={saveRuleAction}
      success="Automation saved"
      onSuccess={onDone}
      redirectTo={values?.id ? undefined : (d) => `/app/automations/${(d as { id: string }).id}`}
      className="space-y-4"
    >
      {values?.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <input type="hidden" name="conditions" value={JSON.stringify(cleanCond)} />
      <input type="hidden" name="actions" value={JSON.stringify(actions)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="name" label="Name">
          <Input required maxLength={200} defaultValue={values?.name} />
        </Field>
        <Field name="trigger" label="When this happens">
          <Select value={trigger} onChange={(e) => setTrigger(e.target.value)}>
            {triggers.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-muted-foreground text-xs sm:col-span-2">
          {triggers.find((t) => t.key === trigger)?.description}
        </p>
        <Field name="description" label="Description (optional)" className="sm:col-span-2">
          <Input maxLength={1000} defaultValue={values?.description} />
        </Field>
      </div>
      {showScore || showDays || showAgency || showAmount ? (
        <fieldset className="rounded-md border p-3">
          <legend className="px-1 text-xs font-semibold">Only if</legend>
          <div className="grid gap-3 sm:grid-cols-4">
            {showScore ? (
              <label className="text-xs">
                Min. relevance score
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={cond.minScore ?? ""}
                  onChange={(e) =>
                    setCond({ ...cond, minScore: e.target.value === "" ? undefined : Number(e.target.value) })
                  }
                />
              </label>
            ) : null}
            {showDays ? (
              <label className="text-xs">
                Within days
                <Input
                  type="number"
                  min={0}
                  max={365}
                  value={cond.daysBefore ?? ""}
                  onChange={(e) =>
                    setCond({
                      ...cond,
                      daysBefore: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </label>
            ) : null}
            {showAgency ? (
              <label className="text-xs">
                Agency contains
                <Input
                  value={cond.agencyContains ?? ""}
                  maxLength={200}
                  onChange={(e) => setCond({ ...cond, agencyContains: e.target.value || undefined })}
                />
              </label>
            ) : null}
            {showAmount ? (
              <label className="text-xs">
                Min. amount ($)
                <Input
                  type="number"
                  min={0}
                  value={cond.minAmount ?? ""}
                  onChange={(e) =>
                    setCond({
                      ...cond,
                      minAmount: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </label>
            ) : null}
          </div>
        </fieldset>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold">Then do this</legend>
        <p className="text-muted-foreground text-[11px]">
          Templates can use {"{{title}}"}, {"{{agency}}"}, {"{{amount}}"}, {"{{dueAt}}"}, {"{{summary}}"}.
        </p>
        {actions.map((a, i) => (
          <div key={i} className="bg-muted/30 rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Select
                aria-label={`Action ${i + 1} type`}
                value={a.type}
                className="w-48"
                onChange={(e) => {
                  const t = e.target.value;
                  upd(
                    i,
                    t === "notify"
                      ? { type: "notify", roles: ["ADMIN"], includeOwner: true }
                      : t === "email"
                        ? {
                            type: "email",
                            to: "org_mailbox",
                            subject: "{{title}}",
                            body: "{{title}}\n\n{{summary}}",
                          }
                        : t === "task"
                          ? { type: "task", title: "Follow up: {{title}}", assignTo: "owner", dueInDays: 2 }
                          : t === "webhook"
                            ? { type: "webhook", endpointId: webhooks[0]?.id ?? "" }
                            : { type: "document", kind: "PROJECT_STATUS_REPORT" },
                  );
                }}
              >
                <option value="notify">Create notification</option>
                <option value="email">Send configured email</option>
                <option value="task">Create task</option>
                <option value="webhook" disabled={!webhooks.length}>
                  Deliver webhook{webhooks.length ? "" : " (add an endpoint first)"}
                </option>
                <option value="document">Generate document</option>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove action"
                onClick={() => setActions((xs) => xs.filter((_, j) => j !== i))}
                disabled={actions.length === 1}
              >
                <Trash2 />
              </Button>
            </div>
            {a.type === "notify" ? (
              <div className="flex flex-wrap gap-3 text-xs">
                {ROLES.map((r) => (
                  <label key={r} className="flex items-center gap-1">
                    <Checkbox
                      checked={a.roles.includes(r)}
                      onChange={(e) =>
                        upd(i, {
                          ...a,
                          roles: e.target.checked ? [...a.roles, r] : a.roles.filter((x) => x !== r),
                        })
                      }
                    />{" "}
                    {lbl(r)}s
                  </label>
                ))}
                <label className="flex items-center gap-1">
                  <Checkbox
                    checked={a.includeOwner}
                    onChange={(e) => upd(i, { ...a, includeOwner: e.target.checked })}
                  />{" "}
                  Record owner
                </label>
              </div>
            ) : null}
            {a.type === "email" ? (
              <div className="grid gap-2">
                <label className="text-xs">
                  To
                  <Select
                    value={a.to === "org_mailbox" ? "org_mailbox" : "custom"}
                    onChange={(e) =>
                      upd(i, { ...a, to: e.target.value === "org_mailbox" ? "org_mailbox" : "" })
                    }
                  >
                    <option value="org_mailbox">Configured bid notification mailbox</option>
                    <option value="custom">Specific address</option>
                  </Select>
                </label>
                {a.to !== "org_mailbox" ? (
                  <Input
                    type="email"
                    aria-label="Recipient address"
                    value={a.to}
                    onChange={(e) => upd(i, { ...a, to: e.target.value })}
                    placeholder="name@company.com"
                  />
                ) : null}
                <Input
                  aria-label="Subject"
                  value={a.subject}
                  onChange={(e) => upd(i, { ...a, subject: e.target.value })}
                  maxLength={200}
                />
                <Textarea
                  aria-label="Body"
                  value={a.body}
                  onChange={(e) => upd(i, { ...a, body: e.target.value })}
                  rows={3}
                />
                <p className="text-muted-foreground text-[11px]">
                  Delivery follows Settings → Email (default: local sink — nothing leaves the server).
                </p>
              </div>
            ) : null}
            {a.type === "task" ? (
              <div className="grid gap-2 sm:grid-cols-[1fr_140px_100px]">
                <Input
                  aria-label="Task title"
                  value={a.title}
                  onChange={(e) => upd(i, { ...a, title: e.target.value })}
                  maxLength={200}
                />
                <Select
                  aria-label="Assign to"
                  value={a.assignTo}
                  onChange={(e) => upd(i, { ...a, assignTo: e.target.value as "owner" | "none" })}
                >
                  <option value="owner">Record owner</option>
                  <option value="none">Unassigned</option>
                </Select>
                <Input
                  aria-label="Due in days"
                  type="number"
                  min={0}
                  value={a.dueInDays}
                  onChange={(e) => upd(i, { ...a, dueInDays: Number(e.target.value) })}
                />
              </div>
            ) : null}
            {a.type === "webhook" ? (
              <Select
                aria-label="Webhook endpoint"
                value={a.endpointId}
                onChange={(e) => upd(i, { ...a, endpointId: e.target.value })}
              >
                {webhooks.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            ) : null}
            {a.type === "document" ? (
              <Select
                aria-label="Document kind"
                value={a.kind}
                onChange={(e) => upd(i, { ...a, kind: e.target.value })}
              >
                {DOC_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {lbl(k)}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setActions((xs) => [...xs, { type: "notify", roles: [], includeOwner: true }])}
          disabled={actions.length >= 10}
        >
          <Plus /> Add action
        </Button>
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton>Save automation</SubmitButton>
      </div>
    </ActionForm>
  );
}
