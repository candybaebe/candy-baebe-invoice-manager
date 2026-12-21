import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { Invoice, InvoiceItem } from "@/lib/types";
import { PageHeader, PageSkeleton } from "@/components/ui/card";
import { InvoiceForm } from "../../invoice-form";
import { loadInvoiceFormData } from "../../form-data";

export const metadata: Metadata = { title: "Edit draft" };

export default function EditInvoicePage(props: PageProps<"/invoices/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton rows={10} />}>
      <EditContent params={props.params} />
    </Suspense>
  );
}

async function EditContent({ params }: { params: PageProps<"/invoices/[id]/edit">["params"] }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireUser();
  const [{ data: inv }, { data: items }, formData] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", id).maybeSingle(),
    supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
    loadInvoiceFormData(supabase),
  ]);
  if (!inv) notFound();
  const invoice = inv as Invoice;
  if (invoice.status !== "draft") redirect(`/invoices/${id}`);

  return (
    <>
      <div className="mb-2 text-sm">
        <Link href={`/invoices/${id}`} className="text-ink-soft hover:text-ink">← Back to draft</Link>
      </div>
      <PageHeader title="Edit"
        accent="draft" description="Drafts can be changed freely until they are issued." />
      <InvoiceForm
        customers={formData.customers}
        services={formData.services}
        paymentTermsDays={formData.paymentTermsDays}
        requestId={crypto.randomUUID()}
        initial={{
          invoice_id: invoice.id,
          customer_id: invoice.customer_id,
          invoice_date: invoice.invoice_date,
          due_date: invoice.due_date,
          discount_amount: Number(invoice.discount_amount) ? String(Number(invoice.discount_amount)) : "",
          notes: invoice.notes ?? "",
          terms_and_conditions: invoice.terms_and_conditions ?? "",
          items: ((items ?? []) as InvoiceItem[]).map((i) => ({
            service_id: i.service_id ?? "",
            description: i.description,
            quantity: String(Number(i.quantity)),
            unit_price: String(Number(i.unit_price)),
          })),
        }}
      />
    </>
  );
}
