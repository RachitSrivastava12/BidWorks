import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-muted text-charcoal ring-border",
  navy: "bg-navy-50 text-navy-700 ring-navy-100",
  orange: "bg-orange-50 text-orange-600 ring-orange-500/25",
  green: "bg-green-50 text-green-800 ring-green-600/20",
  red: "bg-red-50 text-red-800 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25",
  purple: "bg-violet-50 text-violet-800 ring-violet-600/20",
} as const;
export type Tone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Dot({ tone = "neutral" }: { tone?: Tone }) {
  const c: Record<Tone, string> = {
    neutral: "bg-slate-400",
    navy: "bg-navy-600",
    orange: "bg-orange-500",
    green: "bg-green-600",
    red: "bg-red-600",
    amber: "bg-amber-500",
    purple: "bg-violet-600",
  };
  return <span aria-hidden className={cn("inline-block size-1.5 rounded-full", c[tone])} />;
}
