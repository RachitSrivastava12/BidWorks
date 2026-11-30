"use client";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { transitionBidAction } from "./actions";

const NEEDS_REASON = ["LOST", "NO_BID", "CANCELLED"];

export function StageMover({
  bidId,
  allowed,
  labels,
  compact,
  defaultAward,
}: {
  bidId: string;
  allowed: string[];
  labels: Record<string, string>;
  compact?: boolean;
  defaultAward?: string;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(allowed[0] ?? "");
  if (!allowed.length) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // Re-derive the default each time: allowed stages change after every transition.
        if (o) setTo(allowed[0] ?? "");
        setOpen(o);
      }}
      title="Move bid"
      description="Transitions are validated on the server. Submission requires an approved estimate and a complete required checklist."
      trigger={
        <Button
          variant={compact ? "ghost" : "outline"}
          size={compact ? "sm" : "default"}
          aria-label="Move bid to another stage"
        >
          {compact ? (
            <ArrowRight />
          ) : (
            <>
              Move stage <ArrowRight />
            </>
          )}
        </Button>
      }
    >
      <ActionForm
        action={transitionBidAction}
        success="Stage updated"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        <input type="hidden" name="id" value={bidId} />
        <Field name="to" label="New stage">
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            {allowed.map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </Select>
        </Field>
        {to === "AWARDED" ? (
          <Field name="awardAmount" label="Award amount (USD)">
            <Input required inputMode="decimal" defaultValue={defaultAward} placeholder="0.00" />
          </Field>
        ) : null}
        <Field
          name="reason"
          label={
            NEEDS_REASON.includes(to)
              ? "Reason (required)"
              : to === "AWARDED"
                ? "Win reason (optional)"
                : "Note (optional)"
          }
        >
          <Textarea rows={3} required={NEEDS_REASON.includes(to)} maxLength={1000} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton>Move to {labels[to]}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
