"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { recordQuoteAction } from "../../actions";

export function RecordQuoteDialog({
  requestId,
  subs,
}: {
  requestId: string;
  subs: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Record a quote received by phone or email"
      trigger={
        <Button variant="outline">
          <Plus /> Record quote
        </Button>
      }
    >
      <ActionForm
        action={recordQuoteAction}
        success="Quote recorded"
        onSuccess={() => setOpen(false)}
        className="grid grid-cols-2 gap-3"
      >
        <input type="hidden" name="quoteRequestId" value={requestId} />
        <Field name="companyId" label="Subcontractor" className="col-span-2">
          <Select required>
            {subs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="amount" label="Amount">
          <Input required inputMode="decimal" />
        </Field>
        <Field name="contactName" label="Contact">
          <Input required maxLength={200} />
        </Field>
        <Field name="email" label="Email" className="col-span-2">
          <Input required type="email" />
        </Field>
        <Field name="inclusions" label="Inclusions" className="col-span-2">
          <Textarea rows={2} />
        </Field>
        <Field name="exclusions" label="Exclusions" className="col-span-2">
          <Textarea rows={2} />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
