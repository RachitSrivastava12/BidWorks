"use client";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { saveSamKeyAction } from "../opportunities/actions";
import { importExpensesAction, saveIntegrationSettingsAction } from "./actions";

export function SamKeyForm({ enabled }: { enabled: boolean }) {
  return (
    <ActionForm
      action={saveSamKeyAction}
      success="SAM.gov settings saved"
      resetOnSuccess
      className="space-y-2"
    >
      <Field name="apiKey" label="API key" hint="Leave blank to keep the current key">
        <Input type="password" autoComplete="off" maxLength={200} />
      </Field>
      <label className="flex items-center gap-2 text-xs">
        <Checkbox name="enabled" defaultChecked={enabled} /> Enable scheduled synchronization
      </label>
      <SubmitButton size="sm" variant="outline">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

export function IntegrationSettingsForm({
  provider,
  value,
}: {
  provider: "GOOGLE" | "QUICKBOOKS";
  value: string;
}) {
  return (
    <ActionForm
      action={saveIntegrationSettingsAction}
      success="Settings saved"
      className="flex items-end gap-2"
    >
      <input type="hidden" name="provider" value={provider} />
      <Field
        name={provider === "GOOGLE" ? "driveFolderId" : "defaultItemId"}
        label={provider === "GOOGLE" ? "Drive folder ID (optional)" : "Default invoice item ID"}
        className="flex-1"
      >
        <Input defaultValue={value} maxLength={200} />
      </Field>
      <SubmitButton size="sm" variant="outline">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

export function ImportExpensesForm({
  projects,
  since,
}: {
  projects: { id: string; number: string; name: string }[];
  since: string;
}) {
  return (
    <ActionForm
      action={importExpensesAction}
      success="Expenses imported (duplicates skipped)"
      className="grid grid-cols-[1fr_130px_auto] items-end gap-2"
    >
      <Field name="projectId" label="Import expenses into project">
        <Select>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.number} {p.name.slice(0, 30)}
            </option>
          ))}
        </Select>
      </Field>
      <Field name="since" label="Since">
        <Input type="date" defaultValue={since} />
      </Field>
      <SubmitButton size="sm" variant="outline">
        Import
      </SubmitButton>
    </ActionForm>
  );
}
