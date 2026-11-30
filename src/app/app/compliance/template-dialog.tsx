"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { saveChecklistTemplateAction } from "./actions";

const EXAMPLE = JSON.stringify(
  [{ type: "DOCUMENT", label: "Example requirement", required: true, offsetDays: -3 }],
  null,
  2,
);

export function TemplateDialog({
  values,
}: {
  values?: {
    id: string;
    kind: string;
    name: string;
    jurisdiction: string;
    description: string;
    itemsJson: string;
  };
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={values ? `Edit template: ${values.name}` : "New checklist template"}
      description="Compliance items: type (DOCUMENT, CERTIFICATION, INSURANCE, BONDING, REGISTRATION, SUBMISSION, OTHER), label, required, offsetDays (≤ 0, relative to bid due date). Closeout items: category, label, required, responsibleParty, offsetDays (≥ 0)."
      trigger={
        values ? (
          <Button variant="ghost" size="sm">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> Template
          </Button>
        )
      }
    >
      <ActionForm
        action={saveChecklistTemplateAction}
        success="Template saved"
        onSuccess={() => setOpen(false)}
        className="grid gap-3 sm:grid-cols-3"
      >
        {values ? <input type="hidden" name="id" value={values.id} /> : null}
        <Field name="name" label="Name" className="sm:col-span-3">
          <Input required defaultValue={values?.name} maxLength={200} />
        </Field>
        <Field name="kind" label="Kind">
          <Select defaultValue={values?.kind ?? "COMPLIANCE"}>
            <option value="COMPLIANCE">Compliance</option>
            <option value="CLOSEOUT">Closeout</option>
          </Select>
        </Field>
        <Field name="jurisdiction" label="Jurisdiction">
          <Select defaultValue={values?.jurisdiction ?? "FEDERAL"}>
            <option value="FEDERAL">Federal</option>
            <option value="STATE">State</option>
            <option value="LOCAL">Local</option>
            <option value="ANY">Any</option>
          </Select>
        </Field>
        <div />
        <Field name="description" label="Description" className="sm:col-span-3">
          <Input defaultValue={values?.description} maxLength={2000} />
        </Field>
        <Field name="itemsJson" label="Items (JSON)" className="sm:col-span-3">
          <Textarea
            required
            rows={14}
            defaultValue={values?.itemsJson ?? EXAMPLE}
            className="font-mono text-xs"
          />
        </Field>
        <div className="flex justify-end sm:col-span-3">
          <SubmitButton>Save template</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
