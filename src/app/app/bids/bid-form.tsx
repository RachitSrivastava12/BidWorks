"use client";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Input, Select } from "@/components/ui/input";
import { createBidAction, updateBidAction } from "./actions";

export interface BidFormValues {
  id?: string;
  title?: string;
  solicitationNumber?: string | null;
  agencyName?: string | null;
  clientId?: string | null;
  ownerId?: string | null;
  serviceLine?: string;
  dueAt?: string | null;
  bidValue?: string | null;
  expectedMarginPct?: string | null;
}

const SERVICE_LINES: [string, string][] = [
  ["ASPHALT_PAVING", "Asphalt paving"],
  ["CIVIL_SITEWORK", "Civil / site work"],
  ["FACILITY_MAINTENANCE", "Facility maintenance"],
  ["DRAINAGE_UTILITIES", "Drainage & utilities"],
  ["STRIPING_SIGNAGE", "Striping & signage"],
  ["OTHER", "Other"],
];

export function BidForm({
  values = {},
  clients,
  members,
  onDone,
}: {
  values?: BidFormValues;
  clients: { id: string; name: string }[];
  members: { id: string; name: string }[];
  onDone?: () => void;
}) {
  const editing = Boolean(values.id);
  return (
    <ActionForm
      action={editing ? updateBidAction : createBidAction}
      success={editing ? "Bid updated" : "Bid created"}
      onSuccess={onDone}
      redirectTo={editing ? undefined : (d) => `/app/bids/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      {editing ? <input type="hidden" name="id" value={values.id} /> : null}
      <Field name="title" label="Title" className="sm:col-span-2">
        <Input required maxLength={300} defaultValue={values.title} />
      </Field>
      <Field name="solicitationNumber" label="Solicitation number">
        <Input maxLength={200} defaultValue={values.solicitationNumber ?? ""} />
      </Field>
      <Field name="agencyName" label="Agency (as shown on solicitation)">
        <Input maxLength={200} defaultValue={values.agencyName ?? ""} />
      </Field>
      <Field name="clientId" label="Client record (CRM)">
        <Select defaultValue={values.clientId ?? ""}>
          <option value="">— None —</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field name="ownerId" label="Bid owner">
        <Select defaultValue={values.ownerId ?? ""}>
          <option value="">Me</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field name="serviceLine" label="Service line">
        <Select defaultValue={values.serviceLine ?? "ASPHALT_PAVING"}>
          {SERVICE_LINES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field name="dueAt" label="Bid due date">
        <Input type="date" defaultValue={values.dueAt ?? ""} />
      </Field>
      <Field
        name="bidValue"
        label="Bid value (USD)"
        hint="Set automatically from the approved estimate on submission if blank"
      >
        <Input inputMode="decimal" defaultValue={values.bidValue ?? ""} placeholder="0.00" />
      </Field>
      <Field name="expectedMarginPct" label="Expected gross margin %">
        <Input inputMode="decimal" defaultValue={values.expectedMarginPct ?? ""} placeholder="e.g. 10" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{editing ? "Save changes" : "Create bid"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
