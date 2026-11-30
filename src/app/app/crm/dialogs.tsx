"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  addCertificationAction,
  addInsuranceAction,
  createCompanyAction,
  createContactAction,
  logInteractionAction,
  updateCompanyAction,
} from "./actions";

export interface CompanyValues {
  id?: string;
  type: string;
  name?: string;
  governmentLevel?: string;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  uei?: string | null;
  trades?: string[];
  notes?: string | null;
}

const TYPE_LABEL: Record<string, string> = {
  AGENCY: "Government agency",
  COMMERCIAL_CLIENT: "Commercial client",
  SUBCONTRACTOR: "Subcontractor",
  SUPPLIER: "Supplier",
};

export function CompanyDialog({ values, label }: { values: CompanyValues; label?: string }) {
  const [open, setOpen] = useState(false);
  const editing = Boolean(values.id);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={editing ? `Edit ${values.name}` : `New ${TYPE_LABEL[values.type]?.toLowerCase() ?? "company"}`}
      trigger={
        editing ? (
          <Button variant="outline">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button>
            <Plus /> {label ?? `New ${TYPE_LABEL[values.type]?.toLowerCase()}`}
          </Button>
        )
      }
    >
      <ActionForm
        action={editing ? updateCompanyAction : createCompanyAction}
        success={editing ? "Saved" : "Created"}
        onSuccess={() => setOpen(false)}
        redirectTo={editing ? undefined : (d) => `/app/crm/${(d as { id: string }).id}`}
        className="grid gap-3 sm:grid-cols-2"
      >
        {editing ? <input type="hidden" name="id" value={values.id} /> : null}
        <Field name="type" label="Type">
          <Select defaultValue={values.type}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="governmentLevel" label="Government level">
          <Select defaultValue={values.governmentLevel ?? "NONE"}>
            <option value="NONE">Not government</option>
            <option value="FEDERAL">Federal</option>
            <option value="STATE">State</option>
            <option value="LOCAL">Local</option>
          </Select>
        </Field>
        <Field name="name" label="Name" className="sm:col-span-2">
          <Input required maxLength={200} defaultValue={values.name} />
        </Field>
        <Field name="email" label="Email">
          <Input type="email" defaultValue={values.email ?? ""} />
        </Field>
        <Field name="phone" label="Phone">
          <Input defaultValue={values.phone ?? ""} maxLength={40} />
        </Field>
        <Field name="website" label="Website">
          <Input defaultValue={values.website ?? ""} maxLength={300} />
        </Field>
        <Field name="uei" label="UEI">
          <Input defaultValue={values.uei ?? ""} maxLength={12} className="uppercase" />
        </Field>
        <Field name="addressLine1" label="Address" className="sm:col-span-2">
          <Input defaultValue={values.addressLine1 ?? ""} maxLength={300} />
        </Field>
        <div className="grid grid-cols-[1fr_70px_100px] gap-2 sm:col-span-2">
          <Field name="city" label="City">
            <Input defaultValue={values.city ?? ""} maxLength={100} />
          </Field>
          <Field name="state" label="State">
            <Input defaultValue={values.state ?? ""} maxLength={2} className="uppercase" />
          </Field>
          <Field name="postalCode" label="ZIP">
            <Input defaultValue={values.postalCode ?? ""} maxLength={10} />
          </Field>
        </div>
        <Field
          name="trades"
          label="Trades / services"
          className="sm:col-span-2"
          hint="Comma-separated, e.g. Striping, Signage"
        >
          <Input defaultValue={values.trades?.join(", ") ?? ""} />
        </Field>
        <Field name="notes" label="Notes" className="sm:col-span-2">
          <Textarea defaultValue={values.notes ?? ""} rows={3} />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function ContactDialog({
  companyId,
  companies,
}: {
  companyId?: string;
  companies?: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="New contact"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Contact
        </Button>
      }
    >
      <ActionForm
        action={createContactAction}
        success="Contact added"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        {companyId ? (
          <input type="hidden" name="companyId" value={companyId} />
        ) : (
          <Field name="companyId" label="Company" className="col-span-2">
            <Select defaultValue="">
              <option value="">— None —</option>
              {companies?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field name="firstName" label="First name">
          <Input required maxLength={100} />
        </Field>
        <Field name="lastName" label="Last name">
          <Input required maxLength={100} />
        </Field>
        <Field name="title" label="Title" className="col-span-2">
          <Input maxLength={200} />
        </Field>
        <Field name="email" label="Email">
          <Input type="email" />
        </Field>
        <Field name="phone" label="Phone">
          <Input maxLength={40} />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Add contact</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function InteractionForm({ companyId }: { companyId: string }) {
  return (
    <ActionForm
      action={logInteractionAction}
      success="Logged"
      resetOnSuccess
      className="space-y-2 border-b p-3"
    >
      <input type="hidden" name="companyId" value={companyId} />
      <div className="flex gap-2">
        <Select name="type" defaultValue="CALL" className="w-28" aria-label="Interaction type">
          <option value="CALL">Call</option>
          <option value="EMAIL">Email</option>
          <option value="MEETING">Meeting</option>
          <option value="NOTE">Note</option>
        </Select>
        <Input
          name="message"
          required
          maxLength={5000}
          placeholder="What happened?"
          aria-label="Interaction details"
        />
        <SubmitButton size="default" variant="outline">
          Log
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CertificationDialog({ companyId }: { companyId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Add certification, license or registration"
      description="Record what the certificate says. BidWorks does not verify credentials."
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Credential
        </Button>
      }
    >
      <ActionForm
        action={addCertificationAction}
        success="Credential added"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        {companyId ? <input type="hidden" name="companyId" value={companyId} /> : null}
        <Field name="kind" label="Kind">
          <Select defaultValue="CERTIFICATION">
            <option value="CERTIFICATION">Certification</option>
            <option value="LICENSE">License</option>
            <option value="REGISTRATION">Registration</option>
          </Select>
        </Field>
        <Field name="number" label="Number">
          <Input maxLength={100} />
        </Field>
        <Field name="name" label="Name" className="col-span-2">
          <Input required maxLength={200} />
        </Field>
        <Field name="issuer" label="Issuer" className="col-span-2">
          <Input maxLength={200} />
        </Field>
        <Field name="issuedAt" label="Issued">
          <Input type="date" />
        </Field>
        <Field name="expiresAt" label="Expires">
          <Input type="date" />
        </Field>
        <Field name="notes" label="Notes" className="col-span-2">
          <Textarea rows={2} />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function InsuranceDialog({ companyId }: { companyId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Add insurance policy"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Insurance
        </Button>
      }
    >
      <ActionForm
        action={addInsuranceAction}
        success="Policy added"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        {companyId ? <input type="hidden" name="companyId" value={companyId} /> : null}
        <Field name="policyType" label="Policy type" className="col-span-2">
          <Input required maxLength={100} placeholder="General liability" />
        </Field>
        <Field name="carrier" label="Carrier">
          <Input maxLength={200} />
        </Field>
        <Field name="policyNumber" label="Policy number">
          <Input maxLength={100} />
        </Field>
        <Field name="coverageAmount" label="Coverage amount">
          <Input inputMode="decimal" />
        </Field>
        <Field name="expiresAt" label="Expires">
          <Input type="date" />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
