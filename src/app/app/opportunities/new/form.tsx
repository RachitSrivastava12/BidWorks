"use client";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Input, Select, Textarea } from "@/components/ui/input";
import { createManualOpportunityAction } from "../actions";

export function ManualOpportunityForm() {
  return (
    <ActionForm
      action={createManualOpportunityAction}
      success="Opportunity added"
      redirectTo={(d) => `/app/opportunities/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <Field name="source" label="Source">
        <Select defaultValue="MANUAL">
          <option value="MANUAL">Manual / direct</option>
          <option value="BIDNET">BidNet (import-only)</option>
          <option value="STATE_PORTAL">State procurement portal</option>
          <option value="LOCAL_PORTAL">Local government portal</option>
        </Select>
      </Field>
      <Field name="solicitationNumber" label="Solicitation number" hint="Used to de-duplicate future imports">
        <Input maxLength={200} />
      </Field>
      <Field name="title" label="Title" className="sm:col-span-2">
        <Input required maxLength={500} />
      </Field>
      <Field name="agency" label="Agency">
        <Input maxLength={200} />
      </Field>
      <Field name="office" label="Office / department">
        <Input maxLength={200} />
      </Field>
      <Field name="noticeType" label="Notice type" hint="e.g. Invitation to Bid, RFP, RFQ">
        <Input maxLength={100} />
      </Field>
      <Field name="responseDeadline" label="Response deadline">
        <Input type="datetime-local" />
      </Field>
      <Field name="naicsCode" label="NAICS code">
        <Input maxLength={6} inputMode="numeric" />
      </Field>
      <Field name="setAside" label="Set-aside">
        <Input maxLength={200} />
      </Field>
      <Field name="popCity" label="City">
        <Input maxLength={100} />
      </Field>
      <Field name="popState" label="State (2-letter)">
        <Input maxLength={2} className="uppercase" />
      </Field>
      <Field name="sourceUrl" label="Source URL" className="sm:col-span-2">
        <Input type="url" placeholder="https://" />
      </Field>
      <Field name="contactName" label="Contact name">
        <Input maxLength={200} />
      </Field>
      <Field name="contactEmail" label="Contact email">
        <Input type="email" />
      </Field>
      <Field name="description" label="Description" className="sm:col-span-2">
        <Textarea rows={6} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>Add opportunity</SubmitButton>
      </div>
    </ActionForm>
  );
}
