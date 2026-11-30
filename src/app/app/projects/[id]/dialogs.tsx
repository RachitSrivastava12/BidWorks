"use client";
import { useState } from "react";
import { Globe, Pencil, Plus, Receipt } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  addBudgetLineAction,
  addCloseoutItemAction,
  addCostAction,
  addMilestoneAction,
  addRiskAction,
  closeoutItemAction,
  createChangeOrderAction,
  createSubmittalAction,
  publishAction,
  requestInvoiceAction,
  updateProjectAction,
} from "../actions";

const CATS = [
  "LABOR",
  "MATERIALS",
  "EQUIPMENT",
  "SUBCONTRACTOR",
  "MOBILIZATION",
  "TRANSPORTATION",
  "PERMITS",
  "OVERHEAD",
  "CONTINGENCY",
  "BONDS_INSURANCE",
  "TAX",
];
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

function useDialog() {
  const [open, setOpen] = useState(false);
  return { open, onOpenChange: setOpen, close: () => setOpen(false) };
}

export function EditProjectDialog({
  v,
  members,
}: {
  v: {
    projectId: string;
    name: string;
    description: string;
    location: string;
    percentComplete: number;
    plannedEndDate: string;
    pmId: string;
  };
  members: { id: string; name: string }[];
}) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      wide
      title="Edit project"
      trigger={
        <Button variant="outline">
          <Pencil /> Edit
        </Button>
      }
    >
      <ActionForm
        action={updateProjectAction}
        success="Project updated"
        onSuccess={d.close}
        className="grid gap-3 sm:grid-cols-2"
      >
        <input type="hidden" name="projectId" value={v.projectId} />
        <Field name="name" label="Name" className="sm:col-span-2">
          <Input required defaultValue={v.name} maxLength={300} />
        </Field>
        <Field name="location" label="Location">
          <Input defaultValue={v.location} maxLength={300} />
        </Field>
        <Field name="pmId" label="Project manager">
          <Select defaultValue={v.pmId}>
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="percentComplete" label="Percent complete">
          <Input type="number" min={0} max={100} defaultValue={v.percentComplete} />
        </Field>
        <Field name="plannedEndDate" label="Planned end date">
          <Input type="date" defaultValue={v.plannedEndDate} />
        </Field>
        <Field name="description" label="Description" className="sm:col-span-2">
          <Textarea defaultValue={v.description} rows={4} />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function MilestoneDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="Add milestone"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Milestone
        </Button>
      }
    >
      <ActionForm
        action={addMilestoneAction}
        success="Milestone added"
        onSuccess={d.close}
        className="space-y-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="name" label="Name">
          <Input required maxLength={200} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="startDate" label="Start">
            <Input type="date" />
          </Field>
          <Field name="dueDate" label="Due">
            <Input type="date" required />
          </Field>
        </div>
        <div className="flex justify-end">
          <SubmitButton>Add</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function RiskDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="Log risk or issue"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Risk / issue
        </Button>
      }
    >
      <ActionForm action={addRiskAction} success="Logged" onSuccess={d.close} className="space-y-3">
        <input type="hidden" name="projectId" value={projectId} />
        <div className="grid grid-cols-2 gap-3">
          <Field name="kind" label="Type">
            <Select defaultValue="RISK">
              <option value="RISK">Risk</option>
              <option value="ISSUE">Issue</option>
            </Select>
          </Field>
          <Field name="severity" label="Severity">
            <Select defaultValue="MEDIUM">
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </Select>
          </Field>
        </div>
        <Field name="title" label="Title">
          <Input required maxLength={200} />
        </Field>
        <Field name="description" label="Description">
          <Textarea rows={2} />
        </Field>
        <Field name="mitigation" label="Mitigation / response">
          <Textarea rows={2} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function CostDialog({
  projectId,
  budgetLines,
}: {
  projectId: string;
  budgetLines: { id: string; label: string; category: string }[];
}) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="Record actual cost"
      trigger={
        <Button size="sm">
          <Plus /> Cost
        </Button>
      }
    >
      <ActionForm
        action={addCostAction}
        success="Cost recorded"
        onSuccess={d.close}
        className="grid grid-cols-2 gap-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="category" label="Category">
          <Select defaultValue="MATERIALS">
            {CATS.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="amount" label="Amount">
          <Input required inputMode="decimal" />
        </Field>
        <Field name="description" label="Description" className="col-span-2">
          <Input required maxLength={500} />
        </Field>
        <Field name="vendor" label="Vendor">
          <Input maxLength={200} />
        </Field>
        <Field name="reference" label="Invoice / reference">
          <Input maxLength={100} />
        </Field>
        <Field name="incurredAt" label="Date">
          <Input type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field name="budgetLineId" label="Budget line">
          <Select defaultValue="">
            <option value="">— None —</option>
            {budgetLines.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Save cost</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function BudgetLineDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="Add budget line"
      description="Manual budget adjustments are audited. Approved change orders add budget automatically."
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Budget line
        </Button>
      }
    >
      <ActionForm
        action={addBudgetLineAction}
        success="Budget updated"
        onSuccess={d.close}
        className="space-y-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="category" label="Category">
          <Select defaultValue="MATERIALS">
            {CATS.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="description" label="Description">
          <Input required maxLength={200} />
        </Field>
        <Field name="amount" label="Amount (negative to reduce)">
          <Input required inputMode="decimal" />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Add</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function ChangeOrderDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  // Generated once per dialog render; a double-submit returns the same change order.
  const [key, setKey] = useState(() => crypto.randomUUID());
  return (
    <Dialog
      {...d}
      wide
      title="New change order request"
      trigger={
        <Button size="sm">
          <Plus /> Change order
        </Button>
      }
    >
      <ActionForm
        action={createChangeOrderAction}
        success="Change order created"
        onSuccess={() => {
          d.close();
          setKey(crypto.randomUUID());
        }}
        className="grid gap-3 sm:grid-cols-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="idempotencyKey" value={key} />
        <Field name="title" label="Title" className="sm:col-span-3">
          <Input required maxLength={200} />
        </Field>
        <Field name="costImpact" label="Contract value impact" hint="Price to owner; negative for credits">
          <Input required inputMode="decimal" />
        </Field>
        <Field name="budgetImpact" label="Cost budget impact" hint="Defaults to contract impact">
          <Input inputMode="decimal" />
        </Field>
        <Field name="scheduleImpactDays" label="Schedule impact (days)">
          <Input type="number" defaultValue={0} required />
        </Field>
        <Field name="reason" label="Reason" className="sm:col-span-3">
          <Input maxLength={500} placeholder="Differing site condition, owner request, design change…" />
        </Field>
        <Field name="scopeDescription" label="Scope description" className="sm:col-span-3">
          <Textarea required rows={5} />
        </Field>
        <div className="flex justify-end sm:col-span-3">
          <SubmitButton>Create as draft</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function SubmittalDialog({ projectId, nextNumber }: { projectId: string; nextNumber: string }) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="New submittal"
      trigger={
        <Button size="sm">
          <Plus /> Submittal
        </Button>
      }
    >
      <ActionForm
        action={createSubmittalAction}
        success="Submittal created"
        onSuccess={d.close}
        className="grid grid-cols-2 gap-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="number" label="Number">
          <Input required defaultValue={nextNumber} maxLength={20} />
        </Field>
        <Field name="specSection" label="Spec section">
          <Input required maxLength={30} placeholder="32 12 16" />
        </Field>
        <Field name="description" label="Description" className="col-span-2">
          <Input required maxLength={300} />
        </Field>
        <Field name="responsibleParty" label="Responsible party">
          <Input required maxLength={200} />
        </Field>
        <Field name="dueDate" label="Due date">
          <Input type="date" />
        </Field>
        <div className="col-span-2 flex justify-end">
          <SubmitButton>Create</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function CloseoutItemDialog({
  item,
  projectId,
  docs,
}: {
  item: {
    id: string;
    label: string;
    complete: boolean;
    responsibleParty: string;
    dueDate: string;
    notes: string;
    evidenceDocumentId: string;
  };
  projectId: string;
  docs: { id: string; name: string }[];
}) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title={item.label}
      description="Required items need supporting evidence (a document) or a note before completion."
      trigger={
        <Button variant={item.complete ? "ghost" : "outline"} size="sm">
          {item.complete ? "Details" : "Update"}
        </Button>
      }
    >
      <ActionForm
        action={closeoutItemAction}
        success="Closeout item updated"
        onSuccess={d.close}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="projectId" value={projectId} />
        <div className="grid grid-cols-2 gap-3">
          <Field name="responsibleParty" label="Responsible party">
            <Input defaultValue={item.responsibleParty} maxLength={200} />
          </Field>
          <Field name="dueDate" label="Due">
            <Input type="date" defaultValue={item.dueDate} />
          </Field>
        </div>
        <Field
          name="evidenceDocumentId"
          label="Evidence document"
          hint="Upload files on the Documents tab first"
        >
          <Select defaultValue={item.evidenceDocumentId}>
            <option value="">— None —</option>
            {docs.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="notes" label="Notes">
          <Textarea defaultValue={item.notes} rows={3} />
        </Field>
        <fieldset className="flex gap-4 text-[13px]">
          <legend className="sr-only">Status</legend>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="complete"
              value="1"
              defaultChecked={item.complete}
              className="accent-navy-700"
            />{" "}
            Complete
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="complete"
              value="0"
              defaultChecked={!item.complete}
              className="accent-navy-700"
            />{" "}
            Open
          </label>
        </fieldset>
        <div className="flex justify-end">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function AddCloseoutItemDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  const cats = [
    "PUNCH_LIST",
    "FINAL_INSPECTION",
    "AS_BUILTS",
    "WARRANTY",
    "FINAL_INVOICE",
    "RELEASES",
    "ACCEPTANCE",
    "FINAL_REPORT",
    "OTHER",
  ];
  return (
    <Dialog
      {...d}
      title="Add closeout item"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Item
        </Button>
      }
    >
      <ActionForm
        action={addCloseoutItemAction}
        success="Item added"
        onSuccess={d.close}
        className="space-y-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="category" label="Category">
          <Select defaultValue="OTHER">
            {cats.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field name="label" label="Requirement">
          <Input required maxLength={300} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="responsibleParty" label="Responsible">
            <Input maxLength={200} />
          </Field>
          <Field name="dueDate" label="Due">
            <Input type="date" />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox name="required" defaultChecked /> Required for completion
        </label>
        <div className="flex justify-end">
          <SubmitButton>Add</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function PublishDialog({
  v,
}: {
  v: {
    projectId: string;
    isPublished: boolean;
    publicTitle: string;
    publicSummary: string;
    publicClientLabel: string;
    publicLocation: string;
    publicYear: string;
  };
}) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      wide
      title="Public portfolio"
      description="Only the fields below are ever shown on the public website. Internal financials, documents and contacts are never published. Use generic client labels unless you have written permission to name the client."
      trigger={
        <Button variant="outline">
          <Globe /> {v.isPublished ? "Published" : "Publish"}
        </Button>
      }
    >
      <ActionForm
        action={publishAction}
        success="Portfolio settings saved"
        onSuccess={d.close}
        className="grid gap-3 sm:grid-cols-2"
      >
        <input type="hidden" name="projectId" value={v.projectId} />
        <Field name="publicTitle" label="Public title" className="sm:col-span-2">
          <Input defaultValue={v.publicTitle} maxLength={200} />
        </Field>
        <Field name="publicClientLabel" label="Client label" hint="e.g. “Federal land management agency”">
          <Input defaultValue={v.publicClientLabel} maxLength={200} />
        </Field>
        <Field name="publicLocation" label="Location (general)">
          <Input defaultValue={v.publicLocation} maxLength={200} />
        </Field>
        <Field name="publicYear" label="Year">
          <Input type="number" defaultValue={v.publicYear} />
        </Field>
        <Field name="publicSummary" label="Public summary" className="sm:col-span-2">
          <Textarea defaultValue={v.publicSummary} rows={4} maxLength={2000} />
        </Field>
        <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
          <Checkbox name="publish" defaultChecked={v.isPublished} /> Show this project on the public website
        </label>
        <div className="flex justify-end sm:col-span-2">
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function InvoiceDraftDialog({ projectId }: { projectId: string }) {
  const d = useDialog();
  return (
    <Dialog
      {...d}
      title="Prepare invoice draft for QuickBooks"
      description="Creates a pending request only. Nothing is sent to QuickBooks until a Finance or Admin user explicitly approves it on the Integrations page."
      trigger={
        <Button variant="outline" size="sm">
          <Receipt /> Invoice draft
        </Button>
      }
    >
      <ActionForm
        action={requestInvoiceAction}
        success="Invoice draft queued for approval"
        onSuccess={d.close}
        className="space-y-3"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field name="amount" label="Amount">
          <Input required inputMode="decimal" />
        </Field>
        <Field name="description" label="Line description">
          <Textarea required rows={3} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Create draft request</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
