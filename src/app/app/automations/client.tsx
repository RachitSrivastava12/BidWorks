"use client";
import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createWebhookAction, rotateWebhookAction } from "./actions";
import { RuleBuilder, type RuleValues } from "./rule-builder";

export function NewRuleDialog(props: {
  triggers: { key: string; label: string; description: string }[];
  webhooks: { id: string; name: string }[];
  values?: RuleValues;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={props.values?.id ? "Edit automation" : "New automation"}
      trigger={
        <Button variant={props.values ? "outline" : "default"}>
          {props.values ? (
            "Edit"
          ) : (
            <>
              <Plus /> New automation
            </>
          )}
        </Button>
      }
    >
      <RuleBuilder {...props} onDone={() => setOpen(false)} />
    </Dialog>
  );
}

function SecretBox({ secret }: { secret: string }) {
  return (
    <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
      <p className="font-medium">Signing secret — copy it now, it will not be shown again.</p>
      <code className="mt-1 block font-mono break-all select-all">{secret}</code>
    </div>
  );
}

export function NewWebhookDialog() {
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setSecret(null);
      }}
      title="Add webhook endpoint"
      description="Works with Zapier “Catch Hook”, Make “Custom webhook” or any HTTPS endpoint. Private network addresses are blocked."
      trigger={
        <Button size="sm">
          <Plus /> Endpoint
        </Button>
      }
    >
      {secret ? (
        <SecretBox secret={secret} />
      ) : (
        <ActionForm
          action={createWebhookAction}
          success="Endpoint created"
          onSuccess={(d) => setSecret((d as { secret: string }).secret)}
          className="space-y-3"
        >
          <Field name="name" label="Name">
            <Input required maxLength={100} placeholder="Zapier — awards to Slack" />
          </Field>
          <Field name="url" label="HTTPS URL">
            <Input required type="url" placeholder="https://hooks.zapier.com/hooks/catch/…" />
          </Field>
          <div className="flex justify-end">
            <SubmitButton>Create</SubmitButton>
          </div>
        </ActionForm>
      )}
    </Dialog>
  );
}

export function RotateSecretButton({ id }: { id: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setSecret(null);
      }}
      title="Rotate signing secret"
      description="Receivers must be updated with the new secret; signatures made with the old secret will stop verifying."
      trigger={
        <Button variant="ghost" size="sm">
          <KeyRound /> Rotate
        </Button>
      }
    >
      {secret ? (
        <SecretBox secret={secret} />
      ) : (
        <ActionForm
          action={rotateWebhookAction}
          onSuccess={(d) => {
            setSecret((d as { secret: string }).secret);
            toast.success("Secret rotated");
          }}
        >
          <input type="hidden" name="id" value={id} />
          <div className="flex justify-end">
            <SubmitButton variant="destructive">Rotate secret</SubmitButton>
          </div>
        </ActionForm>
      )}
    </Dialog>
  );
}
