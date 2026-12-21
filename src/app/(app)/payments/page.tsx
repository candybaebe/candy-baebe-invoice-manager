import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatIDR, METHOD_LABEL, todayJakarta } from "@/lib/format";
import { firstParam } from "@/lib/search";
import type { InvoiceOverview, Payment } from "@/lib/types";
import { Card, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { RecordPaymentButton } from "../invoices/[id]/invoice-actions";

export const metadata: Metadata = { title: "Payments" };
const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default function PaymentsPage(props: PageProps<"/payments">) {
  return (
    <>
      <PageHeader title="Payments"
        accent="received" description="Cash actually received, and invoices still waiting for payment." />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <PaymentsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type PaymentRow = Payment & { invoices: { invoice_number: string | null; customer_snapshot: { customer_name: string } | null } | null };

async function PaymentsContent({ searchParams }: { searchParams: PageProps<"/payments">["searchParams"] }) {
  const sp = await searchParams;
  const from = firstParam(sp.from);
  const to = firstParam(sp.to);
  const methodParam = firstParam(sp.method);
  const method = methodParam === "bank_transfer" || methodParam === "e_wallet" ? methodParam : undefined;
  const { supabase } = await requireUser();

  let pq = supabase
    .from("payments")
    .select("*, invoices(invoice_number, customer_snapshot)")
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);
  if (isDate(from)) pq = pq.gte("payment_date", from!);
  if (isDate(to)) pq = pq.lte("payment_date", to!);
  if (method) pq = pq.eq("payment_method", method);

  const [{ data: payData, error }, { data: openData }] = await Promise.all([
    pq,
    supabase.from("invoice_overview").select("*").in("status", ["unpaid", "partial", "overdue"]).order("due_date").limit(100),
  ]);
  if (error) throw new Error(error.message);
  const payments = (payData ?? []) as PaymentRow[];
  const open = (openData ?? []) as InvoiceOverview[];
  const total = payments.reduce((s, p) => s + Number(p.amount), 0);
  const today = todayJakarta();
  const filtered = Boolean(from || to || method);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Awaiting payment" description={`${open.length} open invoice${open.length === 1 ? "" : "s"}`} />
        {open.length === 0 ? (
          <EmptyState title="Nothing outstanding" description="Every issued invoice is fully paid." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Customer</Th>
                <Th>Due</Th>
                <Th className="text-right">Balance</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {open.map((inv) => (
                <Tr key={inv.id}>
                  <Td>
                    <Link href={`/invoices/${inv.id}`} className="font-medium hover:text-blush-700">{inv.invoice_number}</Link>
                  </Td>
                  <Td className="text-ink-soft">{inv.customer_name}</Td>
                  <Td className="text-ink-soft">{formatDate(inv.due_date)}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(inv.balance_due)}</Td>
                  <Td><StatusBadge status={inv.status} /></Td>
                  <Td className="text-right">
                    <RecordPaymentButton invoiceId={inv.id} balanceDue={Number(inv.balance_due)} today={today} requestId={crypto.randomUUID()} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Payment history" description={`${payments.length} payment${payments.length === 1 ? "" : "s"} · ${formatIDR(total)} received${filtered ? " in this filter" : ""}`} />
        <form className="grid gap-2 border-b border-line p-4 sm:grid-cols-2 lg:flex lg:items-center">
          <Input type="date" name="from" defaultValue={isDate(from) ? from : ""} className="lg:w-40" aria-label="From date" />
          <Input type="date" name="to" defaultValue={isDate(to) ? to : ""} className="lg:w-40" aria-label="To date" />
          <Select name="method" defaultValue={method ?? ""} className="lg:w-44" aria-label="Method">
            <option value="">All methods</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="e_wallet">E-wallet</option>
          </Select>
          <div className="flex gap-2">
            <button type="submit" className={buttonClass("secondary")}>Filter</button>
            {filtered && <Link href="/payments" className={buttonClass("ghost")}>Clear</Link>}
          </div>
        </form>
        {payments.length === 0 ? (
          <EmptyState title="No payments recorded" description={filtered ? "Nothing matches these filters." : "Payments you record against invoices appear here."} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Invoice</Th>
                <Th>Customer</Th>
                <Th>Method</Th>
                <Th>Reference</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <Tr key={p.id}>
                  <Td className="text-ink-soft">{formatDate(p.payment_date)}</Td>
                  <Td>
                    <Link href={`/invoices/${p.invoice_id}`} className="font-medium hover:text-blush-700">{p.invoices?.invoice_number}</Link>
                  </Td>
                  <Td className="text-ink-soft">{p.invoices?.customer_snapshot?.customer_name}</Td>
                  <Td className="text-ink-soft">{METHOD_LABEL[p.payment_method]}</Td>
                  <Td className="text-ink-soft">{p.payment_reference ?? "—"}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(p.amount)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
