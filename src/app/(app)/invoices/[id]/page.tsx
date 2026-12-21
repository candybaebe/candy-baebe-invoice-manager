import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatDate, formatIDR, formatNumber, METHOD_LABEL, todayJakarta } from "@/lib/format";
import type { BusinessSnapshot, Customer, CustomerSnapshot, Invoice, InvoiceItem, Payment, Profile } from "@/lib/types";
import { Card, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { deletePayment } from "../../payments/actions";
import { DraftActions, PdfActions, RecordPaymentButton } from "./invoice-actions";

export const metadata: Metadata = { title: "Invoice" };

export default function InvoicePage(props: PageProps<"/invoices/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton rows={10} />}>
      <InvoiceContent params={props.params} />
    </Suspense>
  );
}

async function InvoiceContent({ params }: { params: PageProps<"/invoices/[id]">["params"] }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireUser();

  const [{ data: inv }, { data: overview }, { data: items }, { data: payments }] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", id).maybeSingle(),
    supabase.from("invoice_overview").select("status").eq("id", id).maybeSingle(),
    supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("payments").select("*").eq("invoice_id", id).order("payment_date").order("created_at"),
  ]);
  if (!inv) notFound();
  const invoice = inv as Invoice;
  const status = (overview?.status ?? invoice.status) as Invoice["status"];
  const isDraft = invoice.status === "draft";

  // Issued invoices render from their frozen snapshot; drafts show live data.
  let customer: CustomerSnapshot;
  let business: Partial<BusinessSnapshot>;
  if (isDraft) {
    const [{ data: c }, { data: p }] = await Promise.all([
      supabase.from("customers").select("*").eq("id", invoice.customer_id).single(),
      supabase.from("profiles").select("*").limit(1).maybeSingle(),
    ]);
    customer = c as Customer;
    business = (p ?? {}) as Profile;
  } else {
    customer = invoice.customer_snapshot!;
    business = invoice.business_snapshot!;
  }

  const lines = (items ?? []) as InvoiceItem[];
  const pays = (payments ?? []) as Payment[];
  const balance = Number(invoice.balance_due);

  return (
    <>
      <div className="no-print mb-2 text-sm">
        <Link href="/invoices" className="text-ink-soft hover:text-ink">← Invoices</Link>
      </div>
      <PageHeader
        title="Invoice"
        accent={invoice.invoice_number ?? "draft"}
        description={isDraft ? "Not issued yet: no number, not counted as revenue, no PDF." : `Issued ${formatDate(invoice.issued_at)}`}
        actions={
          <div className="no-print flex flex-wrap gap-2">
            {isDraft ? (
              <DraftActions id={invoice.id} />
            ) : (
              <>
                <PdfActions id={invoice.id} />
                {balance > 0 && (
                  <RecordPaymentButton invoiceId={invoice.id} balanceDue={balance} today={todayJakarta()} requestId={crypto.randomUUID()} />
                )}
              </>
            )}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-line p-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Billed to</p>
              <p className="mt-1 font-medium">{customer.customer_name}</p>
              <div className="text-sm text-ink-soft">
                {customer.email && <p>{customer.email}</p>}
                {customer.phone && <p>{customer.phone}</p>}
                {customer.address && <p className="whitespace-pre-line">{customer.address}</p>}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted">Status</dt>
              <dd><StatusBadge status={status} /></dd>
              <dt className="text-muted">Invoice date</dt>
              <dd>{formatDate(invoice.invoice_date)}</dd>
              <dt className="text-muted">Due date</dt>
              <dd>{formatDate(invoice.due_date)}</dd>
              <dt className="text-muted">From</dt>
              <dd>{business.business_name ?? "Candy_baebe"}</dd>
            </dl>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>Description</Th>
                <Th className="text-right">Qty</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <Tr key={l.id}>
                  <Td>
                    <p>{l.description}</p>
                    {l.service_name && l.service_name !== l.description && <p className="text-xs text-muted">{l.service_name}</p>}
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(l.quantity)}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(l.unit_price)}</Td>
                  <Td className="text-right tabular-nums">{formatIDR(l.line_total)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex justify-end border-t border-line p-6">
            <dl className="w-full max-w-xs space-y-2 text-sm">
              <Row label="Subtotal" value={formatIDR(invoice.subtotal)} />
              {Number(invoice.discount_amount) > 0 && <Row label="Discount" value={`− ${formatIDR(invoice.discount_amount)}`} />}
              <Row label="Total" value={formatIDR(invoice.total_amount)} strong />
              {!isDraft && (
                <>
                  <Row label="Amount paid" value={formatIDR(invoice.amount_paid)} />
                  {balance < 0 ? (
                    <Row label="Overpaid (excess)" value={formatIDR(-balance)} warn />
                  ) : (
                    <Row label="Balance due" value={formatIDR(balance)} strong />
                  )}
                </>
              )}
            </dl>
          </div>
          {(invoice.notes || invoice.terms_and_conditions) && (
            <div className="grid gap-6 border-t border-line p-6 text-sm sm:grid-cols-2">
              {invoice.notes && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Notes</p>
                  <p className="mt-1 whitespace-pre-line text-ink-soft">{invoice.notes}</p>
                </div>
              )}
              {invoice.terms_and_conditions && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Terms</p>
                  <p className="mt-1 whitespace-pre-line text-ink-soft">{invoice.terms_and_conditions}</p>
                </div>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Payment history" description={isDraft ? "Issue the invoice to record payments." : `${pays.length} payment${pays.length === 1 ? "" : "s"}`} />
            {pays.length === 0 ? (
              <EmptyState title="No payments yet" description={isDraft ? undefined : "Use “Record payment” when the customer pays."} />
            ) : (
              <ul className="divide-y divide-line">
                {pays.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-4 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium tabular-nums">{formatIDR(p.amount)}</p>
                      <p className="text-xs text-ink-soft">
                        {formatDate(p.payment_date)} · {METHOD_LABEL[p.payment_method]}
                        {p.payment_reference ? ` · ${p.payment_reference}` : ""}
                      </p>
                      {p.notes && <p className="mt-1 text-xs text-muted">{p.notes}</p>}
                    </div>
                    <ConfirmButton
                      size="sm"
                      variant="ghost"
                      title="Delete this payment?"
                      description={`The ${formatIDR(p.amount)} payment will be removed and the invoice balance and status recalculated.`}
                      confirmLabel="Delete payment"
                      action={deletePayment.bind(null, p.id)}
                    >
                      Delete
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {!isDraft && (
            <Card className="p-5 text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Pay to</p>
              <div className="mt-2 space-y-1 text-ink-soft">
                {business.bank_name || business.bank_account_number ? (
                  <p>
                    {business.bank_name} {business.bank_account_number} {business.bank_account_name ? `a.n. ${business.bank_account_name}` : ""}
                  </p>
                ) : null}
                {business.ewallet_provider || business.ewallet_number ? (
                  <p>
                    {business.ewallet_provider} {business.ewallet_number}
                  </p>
                ) : null}
                {!business.bank_account_number && !business.ewallet_number && (
                  <p className="text-muted">
                    No payment details were set when this invoice was issued. Add them in <Link href="/settings" className="text-blush-700 underline">Settings</Link> for future invoices.
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Row({ label, value, strong, warn }: { label: string; value: string; strong?: boolean; warn?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-t border-line pt-2 font-semibold" : ""} ${warn ? "text-warning" : ""}`}>
      <dt className={strong ? "" : "text-ink-soft"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
