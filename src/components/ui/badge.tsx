import { STATUS_LABEL } from "@/lib/format";
import { cn } from "./cn";

const styles: Record<string, string> = {
  draft: "bg-sky-100 text-ink-soft border border-sky-200",
  unpaid: "bg-blush-100 text-maroon border border-blush-200",
  partial: "bg-warning-bg text-warning",
  paid: "bg-success-bg text-success",
  overdue: "bg-danger-bg text-danger",
  active: "bg-success-bg text-success",
  inactive: "bg-line/60 text-ink-soft",
  archived: "bg-line/60 text-ink-soft",
};

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border border-transparent px-2.5 py-0.5 text-xs font-medium", styles[tone] ?? styles.draft)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={status}>{STATUS_LABEL[status] ?? status}</Badge>;
}
