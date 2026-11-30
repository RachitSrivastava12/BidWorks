"use client";
import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input } from "@/components/ui/input";
import { saveSearchAction } from "./actions";

export function SaveSearchForm({ query }: { query: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={<button className="hover:text-foreground hover:underline">Save search</button>}
      title="Save this search"
      description="Reuse these filters later from the sidebar."
    >
      <ActionForm
        action={saveSearchAction}
        success="Search saved"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="query" value={query} />
        <Field name="name" label="Name">
          <Input required maxLength={100} placeholder="e.g. Florida paving due in 30 days" />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox name="notify" /> Notify me about new matches
        </label>
        <div className="flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
