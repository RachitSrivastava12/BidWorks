"use client";
import { useState } from "react";
import { Upload } from "lucide-react";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { uploadDocumentAction } from "@/app/app/documents/actions";

const CATEGORIES = [
  "SOLICITATION",
  "BID_SUBMISSION",
  "ESTIMATE",
  "CONTRACT",
  "SUBMITTAL",
  "CHANGE_ORDER",
  "CLOSEOUT",
  "COMPLIANCE",
  "CERTIFICATE",
  "INSURANCE",
  "QUOTE",
  "DRAWING",
  "PHOTO",
  "OTHER",
];

export function UploadDocumentButton({
  links,
  path,
  documentId,
  label = "Upload",
  defaultCategory = "OTHER",
}: {
  links: Record<string, string>;
  path: string;
  documentId?: string;
  label?: string;
  defaultCategory?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={documentId ? "Upload new version" : "Upload document"}
      description="PDF, Office documents, images, CSV/TXT or DWG. Files are type-checked and stored privately."
      trigger={
        <Button variant={documentId ? "ghost" : "outline"} size="sm">
          <Upload /> {label}
        </Button>
      }
    >
      <ActionForm
        action={uploadDocumentAction}
        success="File uploaded"
        onSuccess={() => setOpen(false)}
        className="space-y-3"
      >
        {Object.entries(links).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="path" value={path} />
        {documentId ? <input type="hidden" name="documentId" value={documentId} /> : null}
        <Field name="file" label="File">
          <Input type="file" required className="h-auto py-1.5" />
        </Field>
        {!documentId ? (
          <>
            <Field name="name" label="Display name" hint="Defaults to the file name">
              <Input maxLength={200} />
            </Field>
            <Field name="category" label="Category">
              <Select defaultValue={defaultCategory}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.charAt(0) + c.slice(1).toLowerCase().replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : (
          <input type="hidden" name="category" value={defaultCategory} />
        )}
        <div className="flex justify-end">
          <SubmitButton pendingText="Uploading…">Upload</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
