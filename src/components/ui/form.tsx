"use client";
import * as React from "react";
import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/server/action";
import { Button, type ButtonProps } from "./button";
import { Label } from "./input";
import { cn } from "@/lib/utils";

type FormAction = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

/** Either a function (client components only) or a string with {key} placeholders filled from the action result. */
export type RedirectTo = string | ((data: unknown) => string | undefined);

function resolveRedirect(r: RedirectTo | undefined, data: unknown): string | undefined {
  if (!r) return undefined;
  if (typeof r === "function") return r(data);
  return r.replace(/\{(\w+)\}/g, (_, k: string) =>
    encodeURIComponent(String((data as Record<string, unknown> | null)?.[k] ?? "")),
  );
}

const ErrorsCtx = React.createContext<Record<string, string[]> | undefined>(undefined);

export function ActionForm({
  action,
  children,
  className,
  success,
  resetOnSuccess,
  onSuccess,
  redirectTo,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  success?: string | ((data: unknown) => string | undefined);
  resetOnSuccess?: boolean;
  onSuccess?: (data: unknown) => void;
  redirectTo?: RedirectTo;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  // Side effects run inside the action (not in a post-render effect) so they still happen when the
  // revalidated page no longer renders this form (e.g. a "Pipeline" button replaced by "View bid").
  const [state, formAction] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const result = await action(prev, fd);
    if (result.ok) {
      const msg = typeof success === "function" ? success(result.data) : (success ?? result.message);
      if (msg) toast.success(msg);
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(result.data);
      const to = resolveRedirect(redirectTo, result.data);
      if (to) router.push(to);
      else router.refresh();
    } else {
      toast.error(result.error);
    }
    return result;
  }, null);
  return (
    <ErrorsCtx.Provider value={state && !state.ok ? state.fieldErrors : undefined}>
      <form ref={ref} action={formAction} className={className} noValidate={false}>
        {state && !state.ok && !state.fieldErrors ? (
          <p
            role="alert"
            className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {state.error}
          </p>
        ) : null}
        {children}
      </form>
    </ErrorsCtx.Provider>
  );
}

export function Field({
  name,
  label,
  hint,
  children,
  className,
}: {
  name: string;
  label: string;
  hint?: string;
  children: React.ReactElement<{
    id?: string;
    name?: string;
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
  }>;
  className?: string;
}) {
  const errors = React.useContext(ErrorsCtx)?.[name];
  const id = `f-${name}`;
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      {React.cloneElement(children, {
        id,
        name,
        "aria-invalid": errors ? true : undefined,
        "aria-describedby": errors ? `${id}-err` : hint ? `${id}-hint` : undefined,
      })}
      {errors ? (
        <p id={`${id}-err`} className="text-destructive mt-1 text-[11px]">
          {errors.join(", ")}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground mt-1 text-[11px]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({
  children,
  className,
  pendingText,
  ...props
}: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} className={className} {...props}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending ? (pendingText ?? children) : children}
    </Button>
  );
}

/** One-click action button (optionally with confirmation) bound to a server action. */
export function ActionButton({
  action,
  fields = {},
  children,
  confirm,
  success,
  variant,
  size,
  className,
  redirectTo,
  title,
}: {
  action: FormAction;
  fields?: Record<string, string>;
  children: React.ReactNode;
  confirm?: string;
  success?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  redirectTo?: RedirectTo;
  title?: string;
}) {
  return (
    <ActionForm action={action} success={success} redirectTo={redirectTo} className={cn("inline", className)}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton
        variant={variant}
        size={size}
        title={title}
        onClick={(e) => {
          if (confirm && !window.confirm(confirm)) e.preventDefault();
        }}
      >
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
