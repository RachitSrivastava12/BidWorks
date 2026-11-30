"use client";
import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { changeOrderStepAction, reviseChangeOrderAction } from "../../../actions";

export function ApproveCODialog({
  id,
  projectId,
  amount,
}: {
  id: string;
  projectId: string;
  amount: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Approve change order"
      description={`Approval adds ${amount} to the revised contract value and updates the project budget. This is applied exactly once and cannot be reversed — issue a credit change order to undo it.`}
      trigger={
        <Button variant="accent">
          <Check /> Approve
        </Button>
      }
    >
      <ActionForm
        action={changeOrderStepAction}
        success="Change order approved and applied"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="step" value="approve" />
        <Field name="notes" label="Approval notes (optional)">
          <Textarea rows={2} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton variant="accent">Approve and apply</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function RejectCODialog({ id, projectId }: { id: string; projectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Reject change order"
      description="Rejected change orders never change contract totals."
      trigger={
        <Button variant="outline">
          <X /> Reject
        </Button>
      }
    >
      <ActionForm
        action={changeOrderStepAction}
        success="Change order rejected"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="step" value="reject" />
        <Field name="notes" label="Reason">
          <Textarea required rows={3} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton variant="destructive">Reject</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function ReviseCODialog({
  v,
}: {
  v: {
    id: string;
    projectId: string;
    title: string;
    scopeDescription: string;
    reason: string;
    costImpact: string;
    budgetImpact: string;
    scheduleImpactDays: number;
  };
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Revise change order"
      description="Each revision is preserved in the history."
      trigger={
        <Button variant="outline">
          <Pencil /> Revise
        </Button>
      }
    >
      <ActionForm
        action={reviseChangeOrderAction}
        success="Revision saved"
        onSuccess={() => setOpen(false)}
        className="grid gap-3 sm:grid-cols-3"
      >
        <input type="hidden" name="id" value={v.id} />
        <input type="hidden" name="projectId" value={v.projectId} />
        <Field name="title" label="Title" className="sm:col-span-3">
          <Input required defaultValue={v.title} maxLength={200} />
        </Field>
        <Field name="costImpact" label="Contract value impact">
          <Input required defaultValue={v.costImpact} inputMode="decimal" />
        </Field>
        <Field name="budgetImpact" label="Cost budget impact">
          <Input defaultValue={v.budgetImpact} inputMode="decimal" />
        </Field>
        <Field name="scheduleImpactDays" label="Schedule impact (days)">
          <Input type="number" required defaultValue={v.scheduleImpactDays} />
        </Field>
        <Field name="reason" label="Reason" className="sm:col-span-3">
          <Input defaultValue={v.reason} maxLength={500} />
        </Field>
        <Field name="scopeDescription" label="Scope" className="sm:col-span-3">
          <Textarea required rows={5} defaultValue={v.scopeDescription} />
        </Field>
        <div className="flex justify-end sm:col-span-3">
          <SubmitButton>Save revision</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
