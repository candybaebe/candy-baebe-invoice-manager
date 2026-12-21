import { formatIDR, formatMonth } from "@/lib/format";

export interface MonthPoint {
  month: string;
  invoiced: number;
  received: number;
}

// Validated categorical pair (light surface): invoiced = sky blue, received = brand rose.
const INVOICED = "#5b8fd1";
const RECEIVED = "#a8435f";

function niceMax(v: number) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function compact(v: number) {
  if (v >= 1_000_000_000) return `${+(v / 1_000_000_000).toFixed(1)} M`;
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)} jt`;
  if (v >= 1_000) return `${+(v / 1_000).toFixed(0)} rb`;
  return String(v);
}

/** Grouped bars: invoiced vs cash received per month. Hover a month for exact values. */
export function MonthlyBars({ data }: { data: MonthPoint[] }) {
  const max = niceMax(Math.max(0, ...data.flatMap((d) => [d.invoiced, d.received])));
  const ticks = [0, 0.5, 1].map((f) => f * max);

  return (
    <figure className="w-full">
      <div className="mb-4 flex items-center gap-4 text-xs text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: INVOICED }} /> Invoiced
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: RECEIVED }} /> Cash received
        </span>
      </div>
      <div className={`relative flex h-48 pl-12 ${data.length > 8 ? "gap-1" : "gap-2"}`}>
        {/* gridlines + y labels */}
        {ticks.map((t) => (
          <div key={t} className="pointer-events-none absolute right-0 left-12 border-t border-line" style={{ bottom: `${(t / max) * 100}%` }}>
            <span className="absolute -top-2 -left-12 w-10 text-right text-[10px] text-muted tabular-nums">{compact(t)}</span>
          </div>
        ))}
        {data.map((d) => (
          <div key={d.month} className="group relative flex min-w-0 flex-1 items-end justify-center gap-[2px]" tabIndex={0}>
            <div className="w-full max-w-4 rounded-t-[4px]" style={{ height: `${(d.invoiced / max) * 100}%`, background: INVOICED, minHeight: d.invoiced > 0 ? 2 : 0 }} />
            <div className="w-full max-w-4 rounded-t-[4px]" style={{ height: `${(d.received / max) * 100}%`, background: RECEIVED, minHeight: d.received > 0 ? 2 : 0 }} />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-max -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg group-hover:block group-focus:block">
              <p className="mb-1 font-medium text-ink">{formatMonth(d.month)}</p>
              <p className="text-ink-soft">Invoiced: <span className="text-ink tabular-nums">{formatIDR(d.invoiced)}</span></p>
              <p className="text-ink-soft">Received: <span className="text-ink tabular-nums">{formatIDR(d.received)}</span></p>
            </div>
          </div>
        ))}
      </div>
      <div className={`mt-2 flex pl-12 ${data.length > 8 ? "gap-1" : "gap-2"}`}>
        {data.map((d, i) => (
          <div key={d.month} className="min-w-0 flex-1 overflow-hidden text-center text-[11px] text-muted">
            {/* With many months, label every other month so labels never collide. */}
            {data.length > 8 && i % 2 === 1 ? "\u00a0" : formatMonth(d.month).split(" ")[0]}
          </div>
        ))}
      </div>
      <figcaption className="sr-only">
        Monthly invoiced amounts and cash received.{" "}
        {data.map((d) => `${formatMonth(d.month)}: invoiced ${formatIDR(d.invoiced)}, received ${formatIDR(d.received)}.`).join(" ")}
      </figcaption>
    </figure>
  );
}
