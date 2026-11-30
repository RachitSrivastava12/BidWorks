import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("rounded-md bg-slate-200/70 motion-safe:animate-pulse", className)} />
  );
}
