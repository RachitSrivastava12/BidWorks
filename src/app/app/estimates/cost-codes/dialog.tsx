"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { upsertCostCodeAction } from "../actions";

const CATS = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
];

export function CostCodeDialog({
  values,
}: {
  values?: {
    id: string;
    code: string;
    description: string;
    category: string;
    defaultUnit: string;
    defaultUnitCost: string;
  };
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={values ? `Edit ${values.code}` : "New cost code"}
      trigger={
        values ? (
          <Button variant="ghost" size="sm">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button>
            <Plus /> New cost code
          </Button>
        )
      }
    >
      <ActionForm
        action={upsertCostCodeAction}
        success="Cost code saved"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        {values ? <input type="hidden" name="id" value={values.id} /> : null}
        <Field name="code" label="Code">
          <Input required maxLength={30} defaultValue={values?.code} className="font-mono" />
        </Field>
        <Field name="category" label="Category">
          <Select defaultValue={values?.category ?? "MATERIALS"}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {c.charAt(0) + c.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="description" label="Description" className="col-span-2">
          <Input required maxLength={300} defaultValue={values?.description} />
        </Field>
        <Field name="defaultUnit" label="Unit">
          <Input required maxLength={20} defaultValue={values?.defaultUnit ?? "EA"} />
        </Field>
        <Field name="defaultUnitCost" label="Unit cost">
          <Input
            required
            inputMode="decimal"
            defaultValue={values?.defaultUnitCost ?? "0"}
            className="text-right"
          />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
