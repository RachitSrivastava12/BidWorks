"use client";
import { useState } from "react";
import { Send, Stamp } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { submittalStepAction } from "../../../actions";

export function SubmitDialog({
  id,
  projectId,
  resubmit,
}: {
  id: string;
  projectId: string;
  resubmit: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={resubmit ? "Resubmit" : "Submit for review"}
      description="Attach the submittal package. A new revision number is assigned automatically."
      trigger={
        <Button>
          <Send /> {resubmit ? "Resubmit" : "Submit"}
        </Button>
      }
    >
      <ActionForm
        action={submittalStepAction}
        success="Submitted"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="step" value="submit" />
        <Field name="file" label="Submittal file (optional)">
          <Input type="file" className="h-auto py-1.5" />
        </Field>
        <div className="flex justify-end">
          <SubmitButton pendingText="Submitting…">Submit</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function ReviewDialog({ id, projectId }: { id: string; projectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Record review outcome"
      description="Comments are required for any outcome other than Approved."
      trigger={
        <Button variant="accent">
          <Stamp /> Record review
        </Button>
      }
    >
      <ActionForm
        action={submittalStepAction}
        success="Review recorded"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="step" value="decide" />
        <Field name="outcome" label="Outcome">
          <Select defaultValue="APPROVED">
            <option value="APPROVED">Approved</option>
            <option value="APPROVED_AS_NOTED">Approved as noted</option>
            <option value="REVISE_AND_RESUBMIT">Revise and resubmit</option>
            <option value="REJECTED">Rejected</option>
          </Select>
        </Field>
        <Field name="comments" label="Reviewer comments">
          <Textarea rows={4} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Save review</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
