"use client";
import { useState } from "react";
import { Check, Save, X } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { decideEstimateAction, saveTemplateAction, updateRatesAction } from "../actions";

export function RatesForm({
  versionId,
  estimateId,
  rates,
  notes,
  editable,
}: {
  versionId: string;
  estimateId: string;
  rates: Record<string, string>;
  notes: string;
  editable: boolean;
}) {
  const fields: [string, string, string][] = [
    ["overheadPct", "Overhead %", "of direct cost"],
    ["contingencyPct", "Contingency %", "of direct cost"],
    ["taxPct", "Sales tax %", "of taxable lines"],
    ["profitPct", "Profit (markup) %", "on cost before bonds"],
    ["bondInsurancePct", "Bonds & insurance %", "of price before bonds"],
  ];
  return (
    <ActionForm
      action={updateRatesAction}
      success="Rates updated — totals recalculated"
      className="space-y-2"
    >
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="estimateId" value={estimateId} />
      <div className="grid grid-cols-2 gap-2">
        {fields.map(([name, label, hint]) => (
          <Field key={name} name={name} label={label} hint={hint}>
            <Input
              defaultValue={rates[name]}
              inputMode="decimal"
              disabled={!editable}
              className="tabular text-right"
            />
          </Field>
        ))}
      </div>
      <Field name="notes" label="Estimate notes / assumptions">
        <Textarea defaultValue={notes} rows={3} disabled={!editable} />
      </Field>
      {editable ? (
        <div className="flex justify-end">
          <SubmitButton size="sm" variant="outline">
            Update rates
          </SubmitButton>
        </div>
      ) : null}
    </ActionForm>
  );
}

export function DecideButtons({ versionId, estimateId }: { versionId: string; estimateId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActionForm action={decideEstimateAction} success="Estimate approved" className="inline">
        <input type="hidden" name="versionId" value={versionId} />
        <input type="hidden" name="estimateId" value={estimateId} />
        <input type="hidden" name="decision" value="APPROVE" />
        <SubmitButton variant="accent">
          <Check /> Approve
        </SubmitButton>
      </ActionForm>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Reject estimate version"
        trigger={
          <Button variant="outline">
            <X /> Reject
          </Button>
        }
      >
        <ActionForm
          action={decideEstimateAction}
          success="Estimate returned to estimator"
          onSuccess={() => setOpen(false)}
          className="space-y-3"
        >
          <input type="hidden" name="versionId" value={versionId} />
          <input type="hidden" name="estimateId" value={estimateId} />
          <input type="hidden" name="decision" value="REJECT" />
          <Field name="reason" label="Reason">
            <Textarea required rows={3} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="destructive">Reject</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function SaveTemplateButton({ versionId, defaultName }: { versionId: string; defaultName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Save as reusable template"
      trigger={
        <Button variant="outline">
          <Save /> Save as template
        </Button>
      }
    >
      <ActionForm
        action={saveTemplateAction}
        success="Template saved"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="versionId" value={versionId} />
        <Field name="name" label="Template name">
          <Input required defaultValue={defaultName} maxLength={200} />
        </Field>
        <Field name="description" label="Description">
          <Textarea rows={2} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Save template</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
