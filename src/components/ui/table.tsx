import * as React from "react";
import { cn } from "@/lib/utils";

/** Wide tables scroll horizontally inside their card; the scroll region is keyboard focusable. */
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div
      className="relative w-full overflow-x-auto focus-visible:outline-offset-[-2px]"
      tabIndex={0}
      role="region"
      aria-label="Table (scroll horizontally on small screens)"
    >
      <table className={cn("w-full border-collapse text-[13px]", className)} {...props} />
    </div>
  );
}
export function THead(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="bg-slate-50/90 text-left" {...props} />;
}
export function TBody(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-border/80 divide-y" {...props} />;
}
export function TR({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("transition-colors hover:bg-slate-50/80", className)} {...props} />;
}
export function TH({
  className,
  numeric,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-border border-b px-3 py-2.5 text-[11px] font-semibold tracking-wide whitespace-nowrap text-slate-600 uppercase first:pl-4 last:pr-4",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}
export function TD({
  className,
  numeric,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        "text-foreground px-3 py-2.5 align-middle first:pl-4 last:pr-4",
        numeric && "tabular text-right whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}
