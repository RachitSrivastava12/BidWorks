"use client";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { saveTemplateConfigAction } from "../actions";

export function TemplateForm({
  kind,
  sections,
  config,
}: {
  kind: string;
  sections: { key: string; label: string }[];
  config: { accentColor: string; headerText: string; footerText: string; sections: Record<string, boolean> };
}) {
  return (
    <ActionForm action={saveTemplateConfigAction} success="Template saved" className="space-y-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="allSections" value={sections.map((s) => s.key).join(",")} />
      <div className="grid grid-cols-[100px_1fr] gap-3">
        <Field name="accentColor" label="Accent">
          <Input type="color" defaultValue={config.accentColor} className="h-8 p-0.5" />
        </Field>
        <Field name="headerText" label="Header text">
          <Input defaultValue={config.headerText} maxLength={200} />
        </Field>
      </div>
      <Field name="footerText" label="Footer text">
        <Input defaultValue={config.footerText} maxLength={300} />
      </Field>
      <fieldset>
        <legend className="mb-1 text-xs font-medium">Sections</legend>
        <div className="grid grid-cols-2 gap-1">
          {sections.map((s) => (
            <label key={s.key} className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                name="sections"
                value={s.key}
                defaultChecked={config.sections[s.key] !== false}
                className="accent-navy-700 size-4"
              />{" "}
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="outline">
          Save
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
