"use client";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { addComplianceItemAction, updateComplianceItemAction, verifyChecklistAction } from "../actions";

export function ItemDialog({
  checklistId,
  item,
  members,
  docs,
}: {
  checklistId: string;
  item: {
    id: string;
    label: string;
    status: string;
    responsibleId: string;
    dueDate: string;
    notes: string;
    evidenceDocumentId: string;
  };
  members: { id: string; name: string }[];
  docs: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={item.label}
      trigger={
        <Button variant="outline" size="sm">
          Update
        </Button>
      }
    >
      <ActionForm
        action={updateComplianceItemAction}
        success="Item updated"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="checklistId" value={checklistId} />
        <Field name="status" label="Status">
          <Select defaultValue={item.status}>
            <option value="NOT_STARTED">Not started</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="COMPLETE">Complete</option>
            <option value="NOT_APPLICABLE">Not applicable</option>
          </Select>
        </Field>
        <Field name="dueDate" label="Due date">
          <Input type="date" defaultValue={item.dueDate} />
        </Field>
        <Field name="responsibleId" label="Responsible" className="col-span-2">
          <Select defaultValue={item.responsibleId}>
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          name="evidenceDocumentId"
          label="Supporting evidence"
          className="col-span-2"
          hint="Upload files on the bid's Documents section first"
        >
          <Select defaultValue={item.evidenceDocumentId}>
            <option value="">— None —</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="notes" label="Notes" className="col-span-2">
          <Textarea defaultValue={item.notes} rows={3} />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function AddItemForm({ checklistId }: { checklistId: string }) {
  return (
    <ActionForm
      action={addComplianceItemAction}
      success="Item added"
      resetOnSuccess
      className="flex flex-wrap items-end gap-2 border-t px-4 py-3"
    >
      <input type="hidden" name="checklistId" value={checklistId} />
      <div>
        <label htmlFor="new-type" className="mb-1 block text-xs font-medium">
          Type
        </label>
        <Select id="new-type" name="type" defaultValue="DOCUMENT" className="w-36">
          {["DOCUMENT", "CERTIFICATION", "INSURANCE", "BONDING", "REGISTRATION", "SUBMISSION", "OTHER"].map(
            (t) => (
              <option key={t} value={t}>
                {t.charAt(0) + t.slice(1).toLowerCase()}
              </option>
            ),
          )}
        </Select>
      </div>
      <div className="min-w-64 flex-1">
        <label htmlFor="new-label" className="mb-1 block text-xs font-medium">
          Requirement
        </label>
        <Input
          id="new-label"
          name="label"
          required
          maxLength={300}
          placeholder="e.g. Signed Buy American certification"
        />
      </div>
      <div>
        <label htmlFor="new-due" className="mb-1 block text-xs font-medium">
          Due
        </label>
        <Input id="new-due" name="dueDate" type="date" />
      </div>
      <label className="flex items-center gap-1.5 pb-2 text-xs">
        <Checkbox name="required" defaultChecked /> Required
      </label>
      <SubmitButton variant="outline">Add item</SubmitButton>
    </ActionForm>
  );
}

export function VerifyDialog({ id, ready }: { id: string; ready: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Verify checklist"
      description="Attest that each item was checked against the actual solicitation, including all amendments. Any later change clears this verification."
      trigger={
        <Button
          variant="accent"
          disabled={!ready}
          title={ready ? undefined : "Complete all required items first"}
        >
          <ShieldCheck /> Verify
        </Button>
      }
    >
      <ActionForm
        action={verifyChecklistAction}
        success="Checklist verified"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={id} />
        <label className="flex items-start gap-2 text-[13px]">
          <Checkbox name="attest" required className="mt-0.5" /> I verified this checklist against the actual
          solicitation and amendments and I am authorized to do so.
        </label>
        <div className="flex justify-end">
          <SubmitButton variant="accent">Record verification</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
