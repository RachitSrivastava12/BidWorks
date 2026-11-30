"use client";
import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Input, Select } from "@/components/ui/input";
import { uploadImportAction } from "../actions";

export function UploadImportForm({
  entities,
  initial,
}: {
  entities: { key: string; label: string; fields: string }[];
  initial?: string;
}) {
  const [entity, setEntity] = useState(entities.some((e) => e.key === initial) ? initial! : entities[0]!.key);
  const spec = entities.find((e) => e.key === entity)!;
  return (
    <ActionForm
      action={uploadImportAction}
      success="File analyzed — review the preview"
      redirectTo={(d) => `/app/settings/data/${(d as { id: string }).id}`}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="entity" label="What are you importing?">
          <Select value={entity} onChange={(e) => setEntity(e.target.value)}>
            {entities.map((e) => (
              <option key={e.key} value={e.key}>
                {e.label}
              </option>
            ))}
          </Select>
        </Field>
        {entity === "OPPORTUNITIES" ? (
          <Field name="source" label="Source (import-only providers)">
            <Select defaultValue="BIDNET">
              <option value="BIDNET">BidNet export</option>
              <option value="STATE_PORTAL">State procurement portal</option>
              <option value="LOCAL_PORTAL">Local government portal</option>
              <option value="MANUAL">Other / manual</option>
            </Select>
          </Field>
        ) : null}
      </div>
      <Field name="file" label="CSV file (max 5 MB, 10,000 rows)">
        <Input type="file" accept=".csv,text/csv" required className="h-auto py-1.5" />
      </Field>
      <p className="text-muted-foreground text-xs">
        Recognized columns ({"*"} = required): <span className="font-mono">{spec.fields}</span>. Headers are
        matched automatically and can be remapped on the next screen.
      </p>
      <SubmitButton pendingText="Analyzing…">Upload & preview</SubmitButton>
    </ActionForm>
  );
}
