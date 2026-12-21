const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Formats a number as Indonesian Rupiah, e.g. "Rp 1.500.000". */
export function formatIDR(value: number | string | null | undefined, currency = "IDR"): string {
  const n = Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  if (currency !== "IDR") {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency }).format(safe);
  }
  // Intl uses a non-breaking space; normalise for PDFs and CSVs.
  return idr.format(safe).replace(/\u00a0/g, " ");
}

/** Plain number with Indonesian grouping, e.g. "1.500.000". */
export function formatNumber(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-05" -> "5 Jan 2027". Works on date-only strings without timezone drift. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2027-01-01" -> "Jan 2027" */
export function formatMonth(value: string): string {
  const [y, m] = value.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Today's date (YYYY-MM-DD) in Jakarta time. */
export function todayJakarta(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Rounds to 2 decimals the same way Postgres round(numeric, 2) does for positive values. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  unpaid: "Unpaid",
  partial: "Partial",
  paid: "Paid",
  overdue: "Overdue",
};

export const METHOD_LABEL: Record<string, string> = {
  bank_transfer: "Bank transfer",
  e_wallet: "E-wallet",
};
