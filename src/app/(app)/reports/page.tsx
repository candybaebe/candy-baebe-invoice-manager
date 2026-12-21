import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatIDR, formatMonth, formatNumber, STATUS_LABEL, todayJakarta } from "@/lib/format";
import { getCustomerSummary, getMonthly, getRevenueByService, getStatusCounts } from "@/lib/reports";
import { firstParam } from "@/lib/search";
import { dateRangeSchema } from "@/lib/validation";
import { Card, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { MonthlyBars } from "@/components/charts/monthly-bars";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage(props: PageProps<"/reports">) {
  return (
    <>
      <PageHeader title="Business"
        accent="reports" description="Revenue, receivables and customer activity for any date range." />
      <Suspense fallback={<PageSkeleton rows={10} />}>
        <ReportsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

function CsvLink({ report, from, to }: { report: string; from: string; to: string }) {
  return (
    <a href={`/api/reports/${report}?from=${from}&to=${to}`} className={buttonClass("secondary", "sm")} download>
      Download CSV
    </a>
  );
}

async function ReportsContent({ searchParams }: { searchParams: PageProps<"/reports">["searchParams"] }) {
  const sp = await searchParams;
  const today = todayJakarta();
  const defaults = { from: `${today.slice(0, 4)}-01-01`, to: today };
  const parsed = dateRangeSchema.safeParse({ from: firstParam(sp.from) ?? defaults.from, to: firstParam(sp.to) ?? defaults.to });
  const range = parsed.success ? parsed.data : defaults;
  const { from, to } = range;
  const { supabase } = await requireUser();

  const [monthly, statuses, services, customers] = await Promise.all([
    getMonthly(supabase, from, to),
    getStatusCounts(supabase, from, to),
    getRevenueByService(supabase, from, to),
    getCustomerSummary(supabase, from, to),
  ]);

  const received = monthly.reduce((s, m) => s + m.received, 0);
  const invoiced = monthly.reduce((s, m) => s + m.invoiced, 0);
  const outstanding = statuses.filter((s) => s.status !== "draft").reduce((s, r) => s + r.balance_due, 0);
  const maxService = Math.max(1, ...services.map((s) => s.net_amount));

  return (
    <div className="space-y-6">
      <Card>
        <form className="flex flex-wrap items-end gap-3 p-4">
          <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-soft">
            From
            <Input type="date" name="from" defaultValue={from} className="w-44" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-soft">
            To
            <Input type="date" name="to" defaultValue={to} className="w-44" />
          </label>
          <button type="submit" className={buttonClass("primary")}>Apply</button>
          <div className="flex flex-wrap gap-1">
            <Link className={buttonClass("ghost", "sm")} href={`/reports?from=${today.slice(0, 7)}-01&to=${today}`}>This month</Link>
            <Link className={buttonClass("ghost", "sm")} href={`/reports?from=${today.slice(0, 4)}-01-01&to=${today}`}>This year</Link>
            <Link className={buttonClass("ghost", "sm")} href={`/reports?from=${Number(today.slice(0, 4)) - 1}-01-01&to=${Number(today.slice(0, 4)) - 1}-12-31`}>Last year</Link>
          </div>
          {!parsed.success && <p className="w-full text-xs text-danger">Invalid date range, showing this year instead.</p>}
        </form>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Cash received" value={formatIDR(received)} hint={`Payments dated ${formatDate(from)} – ${formatDate(to)}`} />
        <Stat label="Invoiced" value={formatIDR(invoiced)} hint="Issued invoices dated in range" />
        <Stat label="Outstanding" value={formatIDR(outstanding)} hint="Unpaid balance on invoices in range" />
      </div>

      <Card>
        <CardHeader title="Monthly revenue" description="Invoiced amounts vs cash actually received" action={<CsvLink report="monthly" from={from} to={to} />} />
        {monthly.length <= 24 && (
          <div className="border-b border-line p-5">
            <MonthlyBars data={monthly} />
          </div>
        )}
        <Table>
          <thead>
            <tr>
              <Th>Month</Th>
              <Th className="text-right">Invoiced</Th>
              <Th className="text-right">Cash received</Th>
              <Th className="text-right">Invoices</Th>
              <Th className="text-right">Payments</Th>
            </tr>
          </thead>
          <tbody>
            {monthly.map((m) => (
              <Tr key={m.month}>
                <Td>{formatMonth(m.month)}</Td>
                <Td className="text-right tabular-nums">{formatIDR(m.invoiced)}</Td>
                <Td className="text-right tabular-nums">{formatIDR(m.received)}</Td>
                <Td className="text-right tabular-nums">{m.invoice_count}</Td>
                <Td className="text-right tabular-nums">{m.payment_count}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Invoices by status" description="Live status, including overdue" action={<CsvLink report="status" from={from} to={to} />} />
          {statuses.length === 0 ? (
            <EmptyState title="No invoices in this range" />
          ) : (
            <Table className="min-w-0">
              <thead>
                <tr>
                  <Th>Status</Th>
                  <Th className="text-right">Count</Th>
                  <Th className="text-right">Total</Th>
                  <Th className="text-right">Outstanding</Th>
                </tr>
              </thead>
              <tbody>
                {statuses.map((s) => (
                  <Tr key={s.status}>
                    <Td><StatusBadge status={s.status} /></Td>
                    <Td className="text-right tabular-nums">{s.invoice_count}</Td>
                    <Td className="text-right tabular-nums">{formatIDR(s.total_amount)}</Td>
                    <Td className="text-right tabular-nums">{s.status === "draft" ? "—" : formatIDR(s.balance_due)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="px-5 py-3 text-xs text-muted">{STATUS_LABEL.draft} invoices are listed for reference only and excluded from revenue.</p>
        </Card>

        <Card>
          <CardHeader title="Revenue by service" description="Issued invoices, net of invoice discounts (pro rata)" action={<CsvLink report="services" from={from} to={to} />} />
          {services.length === 0 ? (
            <EmptyState title="No invoiced services in this range" />
          ) : (
            <ul className="space-y-4 p-5">
              {services.map((s) => (
                <li key={s.service_name}>
                  <div className="mb-1 flex justify-between gap-3 text-sm">
                    <span>{s.service_name}</span>
                    <span className="tabular-nums">{formatIDR(s.net_amount)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-line/60">
                    <div className="h-2 rounded-full bg-maroon" style={{ width: `${Math.max(1, (s.net_amount / maxService) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {s.line_count} line{s.line_count === 1 ? "" : "s"} · qty {formatNumber(s.quantity)} · gross {formatIDR(s.gross_amount)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Customer transaction history"
          description="Per-customer totals for issued invoices in range"
          action={
            <div className="flex gap-2">
              <CsvLink report="customers" from={from} to={to} />
              <a href={`/api/reports/payments?from=${from}&to=${to}`} className={buttonClass("ghost", "sm")} download>
                Payments CSV
              </a>
            </div>
          }
        />
        {customers.length === 0 ? (
          <EmptyState title="No customer activity in this range" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th className="text-right">Invoices</Th>
                <Th className="text-right">Invoiced</Th>
                <Th className="text-right">Paid</Th>
                <Th className="text-right">Outstanding</Th>
                <Th>Last invoice</Th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <Tr key={c.customer_id}>
                  <Td>
                    <Link href={`/customers/${c.customer_id}`} className="font-medium hover:text-blush-700">{c.customer_name}</Link>
                  </Td>
                  <Td className="text-right tabular-nums">{c.invoice_count}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(c.invoiced)}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(c.paid)}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(c.outstanding)}</Td>
                  <Td className="text-ink-soft">{formatDate(c.last_invoice_date)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </Card>
  );
}
