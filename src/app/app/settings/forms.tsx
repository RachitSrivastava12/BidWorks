"use client";
import { useState } from "react";
import { UserPlus } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  changePasswordAction,
  inviteMemberAction,
  updateEmailSettingsAction,
  updateOrgAction,
} from "./actions";

export interface OrgValues {
  name: string;
  legalName: string;
  uei: string;
  cageCode: string;
  naicsCodes: string;
  pscCodes: string;
  keywords: string;
  serviceStates: string;
  socioEconomicStatuses: string[];
  overview: string;
  coreCompetencies: string;
  differentiators: string;
  phone: string;
  email: string;
  website: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  budgetAlertThresholdPct: string;
  defaultOverheadPct: string;
  defaultContingencyPct: string;
  defaultProfitPct: string;
  defaultBondPct: string;
  defaultTaxPct: string;
}

const STATUSES: [string, string][] = [
  ["SMALL_BUSINESS", "Small business"],
  ["8A", "8(a)"],
  ["HUBZONE", "HUBZone"],
  ["SDVOSB", "Service-disabled veteran-owned"],
  ["VOSB", "Veteran-owned"],
  ["WOSB", "Women-owned"],
  ["EDWOSB", "Economically disadvantaged women-owned"],
];

export function OrgForm({ v, editable }: { v: OrgValues; editable: boolean }) {
  return (
    <ActionForm action={updateOrgAction} success="Organization settings saved" className="space-y-6">
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-2 text-[13px] font-semibold">Company profile</legend>
        <Field name="name" label="Display name">
          <Input required defaultValue={v.name} />
        </Field>
        <Field name="legalName" label="Legal name">
          <Input defaultValue={v.legalName} />
        </Field>
        <Field name="website" label="Website">
          <Input defaultValue={v.website} />
        </Field>
        <Field name="uei" label="UEI (12 characters)">
          <Input defaultValue={v.uei} maxLength={12} className="font-mono uppercase" />
        </Field>
        <Field name="cageCode" label="CAGE code">
          <Input defaultValue={v.cageCode} maxLength={5} className="font-mono uppercase" />
        </Field>
        <Field name="phone" label="Phone">
          <Input defaultValue={v.phone} />
        </Field>
        <Field name="email" label="Public email">
          <Input type="email" defaultValue={v.email} />
        </Field>
        <Field name="addressLine1" label="Address">
          <Input defaultValue={v.addressLine1} />
        </Field>
        <div className="grid grid-cols-[1fr_60px_90px] gap-2">
          <Field name="city" label="City">
            <Input defaultValue={v.city} />
          </Field>
          <Field name="state" label="State">
            <Input defaultValue={v.state} maxLength={2} className="uppercase" />
          </Field>
          <Field name="postalCode" label="ZIP">
            <Input defaultValue={v.postalCode} />
          </Field>
        </div>
        <Field
          name="overview"
          label="Company overview (capability statement)"
          className="sm:col-span-2 lg:col-span-3"
        >
          <Textarea defaultValue={v.overview} rows={3} />
        </Field>
        <Field name="coreCompetencies" label="Core competencies (one per line)" className="lg:col-span-1">
          <Textarea defaultValue={v.coreCompetencies} rows={5} />
        </Field>
        <Field name="differentiators" label="Differentiators (one per line)" className="lg:col-span-2">
          <Textarea defaultValue={v.differentiators} rows={5} />
        </Field>
      </fieldset>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 text-[13px] font-semibold">
          Capability profile (drives opportunity relevance)
        </legend>
        <Field name="naicsCodes" label="NAICS codes" hint="Comma-separated, e.g. 237310, 238910">
          <Input defaultValue={v.naicsCodes} />
        </Field>
        <Field name="pscCodes" label="PSC codes">
          <Input defaultValue={v.pscCodes} />
        </Field>
        <Field name="keywords" label="Capability keywords">
          <Input defaultValue={v.keywords} />
        </Field>
        <Field name="serviceStates" label="Service area states">
          <Input defaultValue={v.serviceStates} placeholder="FL, GA" />
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-1 text-xs font-medium">Self-declared socio-economic statuses</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {STATUSES.map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5 text-[13px]">
                <input
                  type="checkbox"
                  name="socioEconomicStatuses"
                  value={k}
                  defaultChecked={v.socioEconomicStatuses.includes(k)}
                  className="accent-navy-700 size-4"
                />{" "}
                {l}
              </label>
            ))}
          </div>
          <p className="text-muted-foreground mt-1 text-[11px]">
            Used only to prioritize opportunities. BidWorks does not verify status or eligibility.
          </p>
        </div>
      </fieldset>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <legend className="mb-1 text-[13px] font-semibold">Estimating defaults & alerts (%)</legend>
        <Field name="defaultOverheadPct" label="Overhead">
          <Input defaultValue={v.defaultOverheadPct} />
        </Field>
        <Field name="defaultContingencyPct" label="Contingency">
          <Input defaultValue={v.defaultContingencyPct} />
        </Field>
        <Field name="defaultProfitPct" label="Profit markup">
          <Input defaultValue={v.defaultProfitPct} />
        </Field>
        <Field name="defaultBondPct" label="Bonds & insurance">
          <Input defaultValue={v.defaultBondPct} />
        </Field>
        <Field name="defaultTaxPct" label="Sales tax">
          <Input defaultValue={v.defaultTaxPct} />
        </Field>
        <Field name="budgetAlertThresholdPct" label="Budget alert at">
          <Input defaultValue={v.budgetAlertThresholdPct} />
        </Field>
      </fieldset>
      {editable ? (
        <div className="flex justify-end">
          <SubmitButton>Save settings</SubmitButton>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">Only admins can change organization settings.</p>
      )}
    </ActionForm>
  );
}

export function InviteDialog() {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setTemp(null);
      }}
      title="Add team member"
      trigger={
        <Button size="sm">
          <UserPlus /> Add member
        </Button>
      }
    >
      {temp ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-medium">
            Temporary password (shown once). Share it securely; the user should change it after signing in.
          </p>
          <code className="mt-1 block font-mono select-all">{temp}</code>
        </div>
      ) : (
        <ActionForm
          action={inviteMemberAction}
          success="Member added"
          onSuccess={(d) => {
            const t = (d as { tempPassword: string | null }).tempPassword;
            if (t) setTemp(t);
            else setOpen(false);
          }}
          className="space-y-3"
        >
          <Field name="name" label="Name">
            <Input required maxLength={200} />
          </Field>
          <Field name="email" label="Email">
            <Input type="email" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field name="role" label="Role">
              <Select defaultValue="VIEWER">
                <option value="ADMIN">Admin</option>
                <option value="ESTIMATOR">Estimator</option>
                <option value="PROJECT_MANAGER">Project manager</option>
                <option value="FINANCE">Finance</option>
                <option value="VIEWER">Viewer</option>
              </Select>
            </Field>
            <Field name="title" label="Job title">
              <Input maxLength={200} />
            </Field>
          </div>
          <div className="flex justify-end">
            <SubmitButton>Add</SubmitButton>
          </div>
        </ActionForm>
      )}
    </Dialog>
  );
}

export function EmailSettingsForm({
  mailbox,
  mode,
  gmailReady,
  smtpReady,
  editable,
}: {
  mailbox: string;
  mode: string;
  gmailReady: boolean;
  smtpReady: boolean;
  editable: boolean;
}) {
  const [m, setM] = useState(mode);
  return (
    <ActionForm
      action={updateEmailSettingsAction}
      success="Email settings saved"
      className="max-w-xl space-y-3"
    >
      <fieldset disabled={!editable} className="space-y-3">
        <Field
          name="bidNotificationEmail"
          label="Bid notification mailbox"
          hint="Used by automations that email “the bid mailbox”"
        >
          <Input type="email" defaultValue={mailbox} />
        </Field>
        <Field name="emailDeliveryMode" label="Delivery">
          <Select value={m} onChange={(e) => setM(e.target.value)}>
            <option value="SINK">Local email sink only (safe default — nothing leaves the server)</option>
            <option value="SMTP" disabled={!smtpReady}>
              SMTP relay{smtpReady ? "" : " (SMTP_URL not configured)"}
            </option>
            <option value="GMAIL" disabled={!gmailReady}>
              Gmail via connected Google account{gmailReady ? "" : " (connect Google first)"}
            </option>
          </Select>
        </Field>
        {m !== "SINK" ? (
          <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            <Checkbox name="confirmExternal" required className="mt-0.5" /> I confirm this organization is
            authorized to send real email to the configured recipients.
          </label>
        ) : null}
      </fieldset>
      {editable ? <SubmitButton>Save</SubmitButton> : null}
    </ActionForm>
  );
}

export function PasswordForm() {
  return (
    <ActionForm
      action={changePasswordAction}
      success="Password changed"
      resetOnSuccess
      className="max-w-sm space-y-3"
    >
      <Field name="current" label="Current password">
        <Input type="password" required autoComplete="current-password" />
      </Field>
      <Field name="next" label="New password" hint="At least 10 characters">
        <Input type="password" required autoComplete="new-password" minLength={10} />
      </Field>
      <Field name="confirm" label="Confirm new password">
        <Input type="password" required autoComplete="new-password" />
      </Field>
      <SubmitButton>Change password</SubmitButton>
    </ActionForm>
  );
}
