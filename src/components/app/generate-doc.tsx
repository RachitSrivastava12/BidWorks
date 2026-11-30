import { Eye, FileDown } from "lucide-react";
import { ActionButton } from "@/components/ui/form";
import { generateDocumentAction } from "@/app/app/documents/actions";

/** Preview (opens inline PDF, nothing saved) + Generate (stores a new document version). */
export function GenerateDocButtons({
  kind,
  refId,
  path,
  label,
  docName,
  canGenerate,
}: {
  kind: string;
  refId: string;
  path: string;
  label: string;
  /** Document name for the success toast when `label` is a verb such as "Generate". */
  docName?: string;
  canGenerate: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <a
        href={`/api/documents/preview?kind=${kind}&ref=${refId}`}
        target="_blank"
        rel="noopener"
        className="bg-surface hover:bg-muted inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs"
        title={`Preview ${label}`}
      >
        <Eye className="size-3.5" /> Preview
      </a>
      {canGenerate ? (
        <ActionButton
          action={generateDocumentAction}
          fields={{ kind, ref: refId, path }}
          size="sm"
          variant="outline"
          success={`${docName ?? label} generated and saved to Documents`}
        >
          <FileDown /> {label}
        </ActionButton>
      ) : null}
    </span>
  );
}
