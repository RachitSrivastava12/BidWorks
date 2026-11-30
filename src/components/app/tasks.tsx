"use client";
import { useState } from "react";
import { Check, Plus, RotateCcw } from "lucide-react";
import { ActionButton, ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { createTaskAction, setTaskStatusAction } from "@/app/app/bids/actions";

export interface TaskRow {
  id: string;
  title: string;
  status: string;
  dueAt: string | null;
  assignee: string | null;
  overdue?: boolean;
}

export function TaskList({ tasks, path, canWrite }: { tasks: TaskRow[]; path: string; canWrite: boolean }) {
  if (!tasks.length)
    return <p className="text-muted-foreground px-4 py-6 text-center text-xs">No tasks yet.</p>;
  return (
    <ul className="divide-y">
      {tasks.map((t) => {
        const overdue = t.overdue;
        return (
          <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <div
                className={`text-[13px] ${t.status === "DONE" ? "text-muted-foreground line-through" : "font-medium"}`}
              >
                {t.title}
              </div>
              <div className="text-muted-foreground text-xs">
                {t.assignee ?? "Unassigned"} ·{" "}
                {t.dueAt
                  ? new Date(t.dueAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "no due date"}
                {overdue ? (
                  <Badge tone="red" className="ml-1.5">
                    Overdue
                  </Badge>
                ) : null}
              </div>
            </div>
            {canWrite ? (
              t.status === "DONE" ? (
                <ActionButton
                  action={setTaskStatusAction}
                  fields={{ id: t.id, status: "OPEN", path }}
                  variant="ghost"
                  size="sm"
                  title="Reopen"
                >
                  <RotateCcw /> Reopen
                </ActionButton>
              ) : (
                <ActionButton
                  action={setTaskStatusAction}
                  fields={{ id: t.id, status: "DONE", path }}
                  variant="outline"
                  size="sm"
                  success="Task completed"
                >
                  <Check /> Done
                </ActionButton>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function NewTaskButton({
  links,
  members,
}: {
  links: Record<string, string>;
  members: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="New task"
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Task
        </Button>
      }
    >
      <ActionForm
        action={createTaskAction}
        success="Task created"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        {Object.entries(links).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Field name="title" label="Title">
          <Input required maxLength={200} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name="assigneeId" label="Assignee">
            <Select defaultValue="">
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field name="dueAt" label="Due date">
            <Input type="date" />
          </Field>
        </div>
        <Field name="description" label="Details">
          <Textarea rows={3} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Create task</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
