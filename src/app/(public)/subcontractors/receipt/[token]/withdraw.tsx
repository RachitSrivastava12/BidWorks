"use client";
import { useActionState } from "react";
import { withdrawQuoteAction } from "@/app/(public)/actions";

export function WithdrawButton({ token }: { token: string }) {
  const [state, action, pending] = useActionState(withdrawQuoteAction, null);
  if (state?.ok)
    return (
      <p role="status" className="text-sm text-green-800">
        Your quotation was withdrawn.
      </p>
    );
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Withdraw this quotation?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="token" value={token} />
      {state && !state.ok ? (
        <p role="alert" className="text-destructive mb-2 text-sm">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="hover:bg-muted rounded-md border px-4 py-2 text-sm disabled:opacity-60"
      >
        Withdraw quotation
      </button>
    </form>
  );
}
