import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatIDR, STATUS_LABEL } from "@/lib/format";
import { firstParam, sanitizeSearch } from "@/lib/search";
import type { InvoiceOverview } from "@/lib/types";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Invoices" };

const STATUSES = ["draft", "unpaid", "partial", "paid", "overdue"] as const;
const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default function InvoicesPage(props: PageProps<"/invoices">) {
  return (
    <>
      <PageHeader
        title="All"
        accent="invoices"
        description="All issued invoices and drafts."
        actions={<LinkButton href="/invoices/new">Create invoice</LinkButton>}
      />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <InvoicesContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function InvoicesContent({ searchParams }: { searchParams: PageProps<"/invoices">["searchParams"] }) {
  const sp = await searchParams;
  const q = sanitizeSearch(firstParam(sp.q));
  const statusParam = firstParam(sp.status);
  const status = STATUSES.find((s) => s === statusParam);
  const from = firstParam(sp.from);
  const to = firstParam(sp.to);
  const { supabase } = await requireUser();

  let query = supabase.from("invoice_overview").select("*").order("invoice_date", { ascending: false }).order("created_at", { ascending: false }).limit(300);
  if (status) query = query.eq("status", status);
  if (isDate(from)) query = query.gte("invoice_date", from!);
  if (isDate(to)) query = query.lte("invoice_date", to!);
  if (q) query = query.or(`invoice_number.ilike.%${q}%,customer_name.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const invoices = (data ?? []) as InvoiceOverview[];
  const filtered = Boolean(q || status || from || to);

  return (
    <Card>
      <form className="grid gap-2 border-b border-line p-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center" role="search">
        <Input name="q" defaultValue={q} placeholder="Invoice no. or customer" className="lg:max-w-56" aria-label="Search invoices" />
        <Select name="status" defaultValue={status ?? ""} className="lg:w-40" aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </Select>
        <Input type="date" name="from" defaultValue={isDate(from) ? from : ""} className="lg:w-40" aria-label="From date" />
        <Input type="date" name="to" defaultValue={isDate(to) ? to : ""} className="lg:w-40" aria-label="To date" />
        <div className="flex gap-2">
          <button type="submit" className={buttonClass("secondary")}>Filter</button>
          {filtered && <Link href="/invoices" className={buttonClass("ghost")}>Clear</Link>}
        </div>
      </form>
      {invoices.length === 0 ? (
        <EmptyState
          title={filtered ? "No invoices match these filters" : "No invoices yet"}
          description={filtered ? "Try widening the date range or clearing the filters." : "Create your first invoice to get started."}
          action={!filtered ? <LinkButton href="/invoices/new" size="sm">Create invoice</LinkButton> : undefined}
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Invoice</Th>
              <Th>Customer</Th>
              <Th>Date</Th>
              <Th>Due</Th>
              <Th className="text-right">Total</Th>
              <Th className="text-right">Balance</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <Tr key={inv.id}>
                <Td>
                  <Link href={`/invoices/${inv.id}`} className="font-medium hover:text-blush-700">
                    {inv.invoice_number ?? <span className="text-ink-soft">Draft</span>}
                  </Link>
                </Td>
                <Td className="text-ink-soft">{inv.customer_name}</Td>
                <Td className="text-ink-soft">{formatDate(inv.invoice_date)}</Td>
                <Td className="text-ink-soft">{formatDate(inv.due_date)}</Td>
                <Td className="text-right tabular-nums">{formatIDR(inv.total_amount)}</Td>
                <Td className="text-right tabular-nums">
                  {Number(inv.balance_due) < 0 ? (
                    <span className="text-warning">+{formatIDR(-inv.balance_due)} over</span>
                  ) : (
                    formatIDR(inv.balance_due)
                  )}
                </Td>
                <Td><StatusBadge status={inv.status} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
