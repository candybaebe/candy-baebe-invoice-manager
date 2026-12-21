import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatIDR } from "@/lib/format";
import type { Customer, InvoiceOverview } from "@/lib/types";
import { Card, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { CustomerPanel } from "./customer-panel";

export const metadata: Metadata = { title: "Customer" };

export default function CustomerPage(props: PageProps<"/customers/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerContent params={props.params} />
    </Suspense>
  );
}

async function CustomerContent({ params }: { params: PageProps<"/customers/[id]">["params"] }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireUser();

  const [{ data: customer }, { data: invoices }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("invoice_overview").select("*").eq("customer_id", id).order("invoice_date", { ascending: false }),
  ]);
  if (!customer) notFound();
  const c = customer as Customer;
  const list = (invoices ?? []) as InvoiceOverview[];
  const issued = list.filter((i) => i.status !== "draft");
  const invoiced = issued.reduce((s, i) => s + Number(i.total_amount), 0);
  const paid = issued.reduce((s, i) => s + Number(i.amount_paid), 0);
  const outstanding = issued.reduce((s, i) => s + Math.max(0, Number(i.balance_due)), 0);

  return (
    <>
      <div className="mb-2 text-sm">
        <Link href="/customers" className="text-ink-soft hover:text-ink">← Customers</Link>
      </div>
      <PageHeader
        title={c.customer_name}
        description={`Customer since ${formatDate(c.created_at)}`}
        actions={
          <>
            {c.archived_at && <Badge tone="archived">Archived</Badge>}
            {!c.archived_at && <LinkButton href={`/invoices/new?customer=${c.id}`}>New invoice</LinkButton>}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <CustomerPanel customer={c} invoiceCount={list.length} />
          <Card className="p-5">
            <dl className="space-y-3 text-sm">
              <Row label="Total invoiced" value={formatIDR(invoiced)} />
              <Row label="Total paid" value={formatIDR(paid)} />
              <Row label="Outstanding" value={formatIDR(outstanding)} strong />
            </dl>
          </Card>
        </div>
        <Card className="lg:col-span-2">
          <CardHeader title="Invoice history" description={`${list.length} invoice${list.length === 1 ? "" : "s"}`} />
          {list.length === 0 ? (
            <EmptyState title="No invoices yet" description="Invoices for this customer will show here." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Invoice</Th>
                  <Th>Date</Th>
                  <Th className="text-right">Total</Th>
                  <Th className="text-right">Balance</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((inv) => (
                  <Tr key={inv.id}>
                    <Td>
                      <Link href={`/invoices/${inv.id}`} className="font-medium hover:text-blush-700">
                        {inv.invoice_number ?? "Draft"}
                      </Link>
                    </Td>
                    <Td className="text-ink-soft">{formatDate(inv.invoice_date)}</Td>
                    <Td className="text-right tabular-nums">{formatIDR(inv.total_amount)}</Td>
                    <Td className="text-right tabular-nums">{formatIDR(Math.max(0, Number(inv.balance_due)))}</Td>
                    <Td><StatusBadge status={inv.status} /></Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-ink-soft">{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
}
