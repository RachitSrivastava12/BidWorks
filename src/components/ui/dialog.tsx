"use client";
import * as React from "react";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Dialog({
  trigger,
  title,
  description,
  children,
  open,
  onOpenChange,
  wide,
}: {
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <D.Trigger asChild>{trigger}</D.Trigger> : null}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[2px] motion-safe:data-[state=open]:animate-[fade-in_120ms_ease-out]" />
        <D.Content
          className={cn(
            "bg-surface fixed top-1/2 left-1/2 z-50 flex max-h-[min(90vh,860px)] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border shadow-2xl focus:outline-none motion-safe:data-[state=open]:animate-[dialog-in_140ms_ease-out]",
            wide ? "max-w-3xl" : "max-w-lg",
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4">
            <div className="min-w-0">
              <D.Title className="text-foreground text-[15px] font-semibold">{title}</D.Title>
              {description ? (
                <D.Description className="text-muted-foreground mt-1 text-[13px] leading-relaxed">
                  {description}
                </D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close
              className="text-muted-foreground hover:bg-muted hover:text-foreground -mt-1 -mr-1 rounded-md p-1.5"
              aria-label="Close dialog"
            >
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="overflow-y-auto px-5 py-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const DialogClose = D.Close;
