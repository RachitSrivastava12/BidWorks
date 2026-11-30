"use client";
import { useState } from "react";
import { Pencil, Plus, ThumbsDown, ThumbsUp } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { BidForm, type BidFormValues } from "../bid-form";
import { addChecklistItemAction, addCompetitorAction, addNoteAction, decisionAction } from "../actions";
import { createEstimateAction } from "../../estimates/actions";
import { createQuoteRequestAction } from "../../subcontractors/actions";
import { createChecklistAction } from "../../compliance/actions";

export function EditBidButton(props: {
  values: BidFormValues;
  clients: { id: string; name: string }[];
  members: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Edit bid"
      trigger={
        <Button variant="outline">
          <Pencil /> Edit
        </Button>
      }
    >
      <BidForm {...props} onDone={() => setOpen(false)} />
    </Dialog>
  );
}

export function DecisionButton({ bidId }: { bidId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Bid / no-bid decision"
      description="Record the go/no-go decision and its rationale. A no-bid closes the pursuit."
      trigger={
        <Button variant="outline">
          <ThumbsUp /> Decision
        </Button>
      }
    >
      <ActionForm
        action={decisionAction}
        success="Decision recorded"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={bidId} />
        <fieldset className="flex gap-4 text-[13px]">
          <legend className="sr-only">Decision</legend>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="decision" value="BID" defaultChecked className="accent-navy-700" />{" "}
            <ThumbsUp className="text-success size-4" /> Bid
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="decision" value="NO_BID" className="accent-navy-700" />{" "}
            <ThumbsDown className="text-destructive size-4" /> No-bid
          </label>
        </fieldset>
        <Field name="reason" label="Rationale">
          <Textarea required rows={4} placeholder="Capability fit, capacity, competition, risk, margin…" />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Record decision</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function NoteForm({ bidId }: { bidId: string }) {
  return (
    <ActionForm action={addNoteAction} success="Note added" resetOnSuccess className="space-y-2 border-b p-3">
      <input type="hidden" name="id" value={bidId} />
      <label htmlFor="note-body" className="sr-only">
        Internal note
      </label>
      <Textarea id="note-body" name="body" rows={2} required placeholder="Add an internal note…" />
      <div className="flex justify-end">
        <SubmitButton size="sm">Add note</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function AddChecklistItem({ bidId }: { bidId: string }) {
  return (
    <ActionForm
      action={addChecklistItemAction}
      resetOnSuccess
      className="flex items-center gap-2 border-t px-4 py-2"
    >
      <input type="hidden" name="bidId" value={bidId} />
      <label htmlFor="cl-label" className="sr-only">
        New checklist item
      </label>
      <Input
        id="cl-label"
        name="label"
        required
        maxLength={300}
        placeholder="Add checklist item"
        className="h-7"
      />
      <label className="flex items-center gap-1 text-xs whitespace-nowrap">
        <Checkbox name="required" defaultChecked /> Required
      </label>
      <SubmitButton size="sm" variant="outline">
        Add
      </SubmitButton>
    </ActionForm>
  );
}

export function AddCompetitor({ bidId }: { bidId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Record competitor"
      description="Only record information you obtained legitimately (e.g. public bid tabulations)."
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Competitor
        </Button>
      }
    >
      <ActionForm
        action={addCompetitorAction}
        success="Competitor recorded"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="bidId" value={bidId} />
        <Field name="name" label="Company">
          <Input required maxLength={200} />
        </Field>
        <Field name="bidAmount" label="Bid amount (if public)">
          <Input inputMode="decimal" />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox name="isWinner" /> Awarded to this competitor
        </label>
        <Field name="notes" label="Notes">
          <Textarea rows={2} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function NewEstimateButton({
  bidId,
  templates,
  defaultName,
}: {
  bidId: string;
  templates: { id: string; name: string }[];
  defaultName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="New estimate"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Estimate
        </Button>
      }
    >
      <ActionForm
        action={createEstimateAction}
        success="Estimate created"
        redirectTo={(d) => `/app/estimates/${(d as { id: string }).id}`}
        className="space-y-3"
      >
        <input type="hidden" name="bidId" value={bidId} />
        <Field name="name" label="Name">
          <Input required defaultValue={defaultName} maxLength={200} />
        </Field>
        <Field name="templateId" label="Start from template">
          <Select defaultValue="">
            <option value="">Blank estimate</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Create</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function NewQuoteRequestButton({ bidId }: { bidId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Request subcontractor quotes"
      description="The scope you write here is what subcontractors see if you publish it to the portal. Solicitation documents are never published automatically."
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Quote request
        </Button>
      }
    >
      <ActionForm
        action={createQuoteRequestAction}
        success="Quote request created"
        onSuccess={() => setOpen(false)}
        className="grid gap-3 sm:grid-cols-2"
      >
        <input type="hidden" name="bidId" value={bidId} />
        <Field name="title" label="Title" className="sm:col-span-2">
          <Input required maxLength={200} />
        </Field>
        <Field name="trade" label="Trade">
          <Input required maxLength={100} placeholder="e.g. Striping" />
        </Field>
        <Field name="dueAt" label="Quotes due">
          <Input type="date" required />
        </Field>
        <Field
          name="location"
          label="General location"
          className="sm:col-span-2"
          hint="Keep it general; do not include secured-site details."
        >
          <Input maxLength={200} />
        </Field>
        <Field name="scope" label="Public scope of work" className="sm:col-span-2">
          <Textarea required rows={5} maxLength={5000} />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <SubmitButton>Create (unpublished)</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function NewComplianceChecklistButton({
  bidId,
  templates,
}: {
  bidId: string;
  templates: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Compliance checklist"
      description="Create a checklist from a template, then tailor it to this solicitation."
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Checklist
        </Button>
      }
    >
      <ActionForm
        action={createChecklistAction}
        success="Checklist created"
        redirectTo={(d) => `/app/compliance/${(d as { id: string }).id}`}
        className="space-y-3"
      >
        <input type="hidden" name="bidId" value={bidId} />
        <Field name="templateId" label="Template">
          <Select required>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Create</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
