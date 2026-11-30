"use client";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Checkbox, Select } from "@/components/ui/input";
import { commitImportAction, updateMappingAction } from "../../actions";

export function MappingForm({
  id,
  headers,
  fields,
  mapping,
  disabled,
}: {
  id: string;
  headers: string[];
  fields: { key: string; label: string; required: boolean }[];
  mapping: Record<string, string>;
  disabled: boolean;
}) {
  const [m, setM] = useState<Record<string, string>>(mapping);
  return (
    <ActionForm
      action={updateMappingAction}
      success="Mapping applied — preview updated"
      className="space-y-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="mapping" value={JSON.stringify(m)} />
      {fields.map((f) => (
        <label key={f.key} className="grid grid-cols-[1fr_170px] items-center gap-2 text-xs">
          <span>
            {f.label} {f.required ? <span className="text-destructive">*</span> : null}
          </span>
          <Select
            value={m[f.key] ?? ""}
            disabled={disabled}
            onChange={(e) => setM({ ...m, [f.key]: e.target.value })}
            aria-label={`Column for ${f.label}`}
          >
            <option value="">— not mapped —</option>
            {headers.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </Select>
        </label>
      ))}
      {!disabled ? (
        <div className="flex justify-end pt-1">
          <SubmitButton size="sm" variant="outline">
            Apply mapping
          </SubmitButton>
        </div>
      ) : null}
    </ActionForm>
  );
}

export function CommitForm({
  id,
  invalid,
  valid,
  missing,
}: {
  id: string;
  invalid: number;
  valid: number;
  missing: string[];
}) {
  return (
    <ActionForm
      action={commitImportAction}
      success={(d) => `Import committed: ${(d as { created: number }).created} record(s) written`}
      className="space-y-3"
    >
      <input type="hidden" name="id" value={id} />
      {missing.length ? (
        <p className="text-destructive text-xs">Map required columns first: {missing.join(", ")}</p>
      ) : null}
      <p className="text-muted-foreground text-xs">{valid} row(s) will be written in a single transaction.</p>
      {invalid > 0 ? (
        <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          <Checkbox name="acknowledgeInvalid" required className="mt-0.5" /> I understand {invalid} invalid
          row(s) will NOT be imported. They stay listed in this import&apos;s report.
        </label>
      ) : null}
      <SubmitButton disabled={missing.length > 0 || valid === 0}>Commit import</SubmitButton>
    </ActionForm>
  );
}
