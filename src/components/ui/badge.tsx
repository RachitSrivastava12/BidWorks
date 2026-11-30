import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-300/70",
  navy: "bg-navy-50 text-navy-700 ring-navy-600/25",
  orange: "bg-orange-50 text-orange-700 ring-orange-500/30",
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/25",
  red: "bg-red-50 text-red-800 ring-red-600/25",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/30",
  purple: "bg-violet-50 text-violet-800 ring-violet-600/20",
} as const;
export type Tone = keyof typeof tones;

const dots: Record<Tone, string> = {
  neutral: "bg-slate-400",
  navy: "bg-navy-600",
  orange: "bg-orange-500",
  green: "bg-emerald-600",
  red: "bg-red-600",
  amber: "bg-amber-500",
  purple: "bg-violet-600",
};

export function Badge({
  tone = "neutral",
  dot,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] leading-[18px] font-medium whitespace-nowrap ring-1 ring-inset",
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span aria-hidden className={cn("inline-block size-1.5 rounded-full", dots[tone])} /> : null}
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral" }: { tone?: Tone }) {
  return <span aria-hidden className={cn("inline-block size-1.5 rounded-full", dots[tone])} />;
}
