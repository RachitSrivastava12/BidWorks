"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const C = {
  navy: "#2f5a8a",
  orange: "#e07a1f",
  slate: "#9aa5b1",
  green: "#17803d",
  red: "#b42318",
  purple: "#6d4fc2",
};
const axis = { fontSize: 11, fill: "#5d6b78" };
const usd = (v: number) =>
  Math.abs(v) >= 1e6
    ? `$${(v / 1e6).toFixed(1)}M`
    : Math.abs(v) >= 1e3
      ? `$${Math.round(v / 1e3)}K`
      : `$${v}`;
const usdFull = (v: unknown) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    Number(v),
  );
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (m: string) => {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${(y ?? "").slice(2)}`;
};
const tooltipStyle = { fontSize: 12, borderRadius: 6, border: "1px solid #dfe3e8" };

function Empty() {
  return (
    <div className="text-muted-foreground grid h-full place-items-center text-xs">
      No data for this period.
    </div>
  );
}

export function MonthlyActivityChart({
  data,
}: {
  data: { month: string; created: number; submitted: number; awarded: number; lost: number }[];
}) {
  if (!data.some((d) => d.created || d.submitted || d.awarded || d.lost)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef1f4" />
        <XAxis dataKey="month" tickFormatter={month} tick={axis} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
        <Tooltip labelFormatter={(l) => month(String(l))} contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 11 }} iconType="square" iconSize={8} />
        <Bar dataKey="created" name="New bids" fill={C.slate} radius={[2, 2, 0, 0]} />
        <Bar dataKey="submitted" name="Submitted" fill={C.navy} radius={[2, 2, 0, 0]} />
        <Bar dataKey="awarded" name="Awarded" fill={C.green} radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function WinLossChart({
  data,
}: {
  data: { month: string; awarded: number; lost: number; winRate: number | null }[];
}) {
  if (!data.some((d) => d.awarded || d.lost)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 0, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef1f4" />
        <XAxis dataKey="month" tickFormatter={month} tick={axis} tickLine={false} axisLine={false} />
        <YAxis yAxisId="c" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
        <YAxis
          yAxisId="p"
          orientation="right"
          domain={[0, 100]}
          tickFormatter={(v) => `${v}%`}
          tick={axis}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip labelFormatter={(l) => month(String(l))} contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
        <Bar yAxisId="c" dataKey="awarded" name="Won" stackId="a" fill={C.green} />
        <Bar yAxisId="c" dataKey="lost" name="Lost" stackId="a" fill={C.red} radius={[2, 2, 0, 0]} />
        <Line
          yAxisId="p"
          dataKey="winRate"
          name="Win rate %"
          stroke={C.orange}
          strokeWidth={2}
          dot={{ r: 2 }}
          connectNulls
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function HorizontalValueChart({
  data,
  color = "navy",
  labelWidth = 150,
}: {
  data: { key: string; value: number }[];
  color?: keyof typeof C;
  labelWidth?: number;
}) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke="#eef1f4" />
        <XAxis type="number" tickFormatter={usd} tick={axis} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="key"
          width={labelWidth}
          tick={{ ...axis, fontSize: 10.5 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v: string) => (v.length > 26 ? `${v.slice(0, 25)}…` : v).replaceAll("_", " ")}
        />
        <Tooltip formatter={(v) => usdFull(v)} contentStyle={tooltipStyle} />
        <Bar dataKey="value" name="Value" fill={C[color]} radius={[0, 2, 2, 0]} barSize={14} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ProjectFinancialChart({
  data,
}: {
  data: { name: string; label: string; contract: number; budget: number; actual: number }[];
}) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef1f4" />
        <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tickFormatter={usd} tick={axis} tickLine={false} axisLine={false} />
        <Tooltip formatter={(v) => usdFull(v)} contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
        <Bar dataKey="contract" name="Revised contract" fill={C.navy} radius={[2, 2, 0, 0]} />
        <Bar dataKey="budget" name="Revised budget" fill={C.slate} radius={[2, 2, 0, 0]} />
        <Bar dataKey="actual" name="Actual cost" fill={C.orange} radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CountBarChart({
  data,
  xKey,
  color = "navy",
  highlightFirst,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  color?: keyof typeof C;
  highlightFirst?: boolean;
}) {
  if (!data.some((d) => Number(d.count) > 0)) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef1f4" />
        <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={tooltipStyle} />
        <Bar dataKey="count" name="Count" radius={[2, 2, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={highlightFirst && i === 0 ? C.red : C[color]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function FunnelChart({ data }: { data: { stage: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  if (!data.some((d) => d.count)) return <Empty />;
  return (
    <ol className="space-y-2">
      {data.map((d, i) => {
        const prev = i > 0 ? data[i - 1]!.count : 0;
        const conv = i > 0 && prev ? Math.round((d.count / prev) * 100) : null;
        return (
          <li key={d.stage} className="grid grid-cols-[90px_1fr_70px] items-center gap-2 text-xs">
            <span className="text-muted-foreground">{d.stage}</span>
            <div className="bg-muted h-6 rounded">
              <div
                className="tabular flex h-6 items-center rounded px-2 text-[11px] font-medium text-white"
                style={{
                  width: `${Math.max(6, (d.count / max) * 100)}%`,
                  backgroundColor: i === data.length - 1 ? C.green : C.navy,
                }}
              >
                {d.count}
              </div>
            </div>
            <span className="text-muted-foreground tabular text-right">
              {conv !== null ? `${conv}% conv.` : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
