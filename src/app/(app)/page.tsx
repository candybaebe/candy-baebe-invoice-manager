import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { addDays, formatDate, formatIDR, todayJakarta } from "@/lib/format";
import type { InvoiceOverview } from "@/lib/types";
import { Card, CardHeader, EmptyState, PageHeader, PageSkeleton, Polaroid } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { MonthlyBars } from "@/components/charts/monthly-bars";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Hello,"
        accent="Candy_baebe"
        description="Cash received, outstanding balances and what happened lately."
        actions={<LinkButton href="/invoices/new">Create invoice</LinkButton>}
      />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

interface Summary {
  cash_received: number;
  invoiced_total: number;
  outstanding_total: number;
  overpaid_total: number;
  invoice_count: number;
  draft_count: number;
  paid_count: number;
  unpaid_count: number;
  partial_count: number;
  overdue_count: number;
}

async function DashboardContent() {
  const { supabase } = await requireUser();
  const today = todayJakarta();
  const from = `${addDays(`${today.slice(0, 7)}-01`, -150).slice(0, 7)}-01`;

  const [summaryRes, recentRes, monthlyRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    supabase.from("invoice_overview").select("*").order("created_at", { ascending: false }).limit(6),
    supabase.rpc("monthly_summary", { p_from: from, p_to: today }),
  ]);

  if (summaryRes.error) throw new Error(summaryRes.error.message);
  const s = summaryRes.data as Summary;
  const recent = (recentRes.data ?? []) as InvoiceOverview[];
  const monthly = ((monthlyRes.data ?? []) as Array<{ month: string; invoiced: number; received: number }>).map((m) => ({
    month: m.month,
    invoiced: Number(m.invoiced),
    received: Number(m.received),
  }));

  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        <Stat tint="pink" tilt={-1} label="cash received" value={formatIDR(s.cash_received)} hint="Sum of all recorded payments" />
        <Stat tint="sky" tilt={1} label="outstanding balance" value={formatIDR(s.outstanding_total)} hint="Issued invoices not yet paid" />
        <Stat
          tint="butter"
          tilt={-1}
          label="total invoiced"
          value={formatIDR(s.invoiced_total)}
          hint={Number(s.overpaid_total) > 0 ? `Includes ${formatIDR(s.overpaid_total)} overpaid` : "Issued invoices (excludes drafts)"}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Count label="Issued" value={s.invoice_count} href="/invoices" />
        <Count label="Paid" value={s.paid_count} href="/invoices?status=paid" />
        <Count label="Unpaid" value={s.unpaid_count} href="/invoices?status=unpaid" />
        <Count label="Partially paid" value={s.partial_count} href="/invoices?status=partial" />
        <Count label="Overdue" value={s.overdue_count} href="/invoices?status=overdue" warn={s.overdue_count > 0} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Monthly revenue" description="Invoiced vs cash received, last 6 months" />
          <div className="p-5">
            <MonthlyBars data={monthly} />
          </div>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader
            title="Recent invoices"
            action={
              <Link href="/invoices" className="rounded-full border border-ink/60 bg-white px-3 py-1 text-xs font-medium hover:bg-butter">
                View all
              </Link>
            }
          />
          {recent.length === 0 ? (
            <EmptyState
              title="No invoices yet"
              description="Create your first invoice to see it here."
              action={<LinkButton href="/invoices/new" size="sm">Create invoice</LinkButton>}
            />
          ) : (
            <Table className="min-w-[520px]">
              <thead>
                <tr>
                  <Th>Invoice</Th>
                  <Th>Customer</Th>
                  <Th>Due</Th>
                  <Th className="text-right">Total</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {recent.map((inv) => (
                  <Tr key={inv.id}>
                    <Td>
                      <Link href={`/invoices/${inv.id}`} className="font-medium hover:text-blush-700">
                        {inv.invoice_number ?? "Draft"}
                      </Link>
                    </Td>
                    <Td className="text-ink-soft">{inv.customer_name}</Td>
                    <Td className="text-ink-soft">{formatDate(inv.due_date)}</Td>
                    <Td className="text-right tabular-nums">{formatIDR(inv.total_amount)}</Td>
                    <Td>
                      <StatusBadge status={inv.status} />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
      {s.draft_count > 0 && (
        <p className="text-xs text-muted">
          {s.draft_count} draft invoice{s.draft_count === 1 ? "" : "s"} not counted above.{" "}
          <Link href="/invoices?status=draft" className="text-blush-700 hover:underline">
            Review drafts
          </Link>
        </p>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tint,
  tilt,
}: {
  label: string;
  value: string;
  hint: string;
  tint: "pink" | "sky" | "butter";
  tilt: -1 | 1;
}) {
  return (
    <Polaroid tint={tint} tilt={tilt} caption={label}>
      <p className="text-[28px] font-semibold leading-tight tracking-tight tabular-nums text-ink">{value}</p>
      <p className="mt-1 text-xs text-ink-soft">{hint}</p>
    </Polaroid>
  );
}

function Count({ label, value, href, warn }: { label: string; value: number; href: string; warn?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2 rounded-full border bg-white/80 py-1.5 pr-4 pl-1.5 text-sm transition-colors hover:bg-white ${
        warn ? "border-danger/60" : "border-ink/60"
      }`}
    >
      <span className={`grid h-7 min-w-7 place-items-center rounded-full px-2 text-xs font-semibold tabular-nums ${warn ? "bg-danger text-white" : "bg-ink text-white"}`}>
        {value}
      </span>
      <span className="underline underline-offset-4">{label}</span>
    </Link>
  );
}
