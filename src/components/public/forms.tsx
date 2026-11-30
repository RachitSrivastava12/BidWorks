"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { contactAction, portalQuoteAction, type PublicResult } from "@/app/(public)/actions";
import { Input, Label, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="bg-accent inline-flex items-center gap-2 rounded-sm px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null} {children}
    </button>
  );
}

function F({
  name,
  label,
  state,
  children,
  className,
}: {
  name: string;
  label: string;
  state: PublicResult | null;
  children: React.ReactElement<Record<string, unknown>>;
  className?: string;
}) {
  const err = state && !state.ok ? state.fieldErrors?.[name] : undefined;
  return (
    <div className={className}>
      <Label htmlFor={`p-${name}`} className="text-navy-950 text-sm font-medium">
        {label}
      </Label>
      <children.type
        {...children.props}
        id={`p-${name}`}
        name={name}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `p-${name}-e` : undefined}
        className={cn("h-11 rounded-sm bg-white px-3 text-[15px]", children.props.className as string)}
      />
      {err ? (
        <p id={`p-${name}-e`} className="text-destructive mt-1 text-xs">
          {err.join(", ")}
        </p>
      ) : null}
    </div>
  );
}

/** Honeypot field hidden from people and assistive tech; bots tend to fill it. */
function Honeypot() {
  return (
    <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>
        Website
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

export function ContactForm() {
  const [state, action] = useActionState(contactAction, null);
  const [startedAt] = useState(() => Date.now());
  if (state?.ok) {
    return (
      <div
        role="status"
        className="rounded-lg border border-green-200 bg-green-50 p-6 text-sm text-green-900"
      >
        <p className="font-semibold">Thank you — your message was received.</p>
        <p className="mt-1">Our estimating team typically responds within one business day.</p>
      </div>
    );
  }
  return (
    <form action={action} className="relative grid gap-4 sm:grid-cols-2" noValidate>
      <Honeypot />
      <input type="hidden" name="startedAt" value={startedAt} />
      {state && !state.ok ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2"
        >
          {state.error}
        </p>
      ) : null}
      <F name="name" label="Name *" state={state}>
        <Input required autoComplete="name" />
      </F>
      <F name="email" label="Email *" state={state}>
        <Input type="email" required autoComplete="email" />
      </F>
      <F name="company" label="Organization" state={state}>
        <Input autoComplete="organization" />
      </F>
      <F name="phone" label="Phone" state={state}>
        <Input type="tel" autoComplete="tel" />
      </F>
      <F name="message" label="How can we help? *" state={state} className="sm:col-span-2">
        <Textarea required rows={6} className="!h-auto" />
      </F>
      <div className="sm:col-span-2">
        <Submit>Send message</Submit>
      </div>
    </form>
  );
}

export function PortalQuoteForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(portalQuoteAction, null);
  if (state?.ok && state.token) {
    return (
      <div
        role="status"
        className="rounded-lg border border-green-200 bg-green-50 p-6 text-sm text-green-900"
      >
        <p className="text-base font-semibold">Quotation received.</p>
        <p className="mt-1">
          Save this private receipt link — it is the only way to view or withdraw your submission:
        </p>
        <Link
          href={`/subcontractors/receipt/${state.token}`}
          className="text-navy-700 mt-2 block font-mono text-xs break-all underline"
        >{`/subcontractors/receipt/${state.token}`}</Link>
      </div>
    );
  }
  return (
    <form action={action} className="relative grid gap-4 sm:grid-cols-2" encType="multipart/form-data">
      <Honeypot />
      <input type="hidden" name="slug" value={slug} />
      {state && !state.ok ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2"
        >
          {state.error}
        </p>
      ) : null}
      <F name="companyName" label="Company name *" state={state}>
        <Input required autoComplete="organization" />
      </F>
      <F name="contactName" label="Contact name *" state={state}>
        <Input required autoComplete="name" />
      </F>
      <F name="email" label="Email *" state={state}>
        <Input type="email" required autoComplete="email" />
      </F>
      <F name="phone" label="Phone" state={state}>
        <Input type="tel" />
      </F>
      <F name="amount" label="Quotation amount (USD) *" state={state}>
        <Input required inputMode="decimal" placeholder="25,000.00" />
      </F>
      <F name="validUntil" label="Valid until" state={state}>
        <Input type="date" />
      </F>
      <F name="inclusions" label="Inclusions" state={state} className="sm:col-span-2">
        <Textarea rows={3} className="!h-auto" />
      </F>
      <F name="exclusions" label="Exclusions / clarifications" state={state} className="sm:col-span-2">
        <Textarea rows={3} className="!h-auto" />
      </F>
      <F name="notes" label="Notes" state={state} className="sm:col-span-2">
        <Textarea rows={2} className="!h-auto" />
      </F>
      <div className="sm:col-span-2">
        <Label htmlFor="p-files" className="text-sm">
          Supporting documents (PDF, Office, images; up to 5 files, 15 MB each)
        </Label>
        <input
          id="p-files"
          name="files"
          type="file"
          multiple
          accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.csv,.txt"
          className="block w-full text-sm"
        />
      </div>
      <div className="sm:col-span-2">
        <Submit>Submit quotation</Submit>
      </div>
    </form>
  );
}
