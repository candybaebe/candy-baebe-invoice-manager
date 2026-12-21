import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { addDays, todayJakarta } from "@/lib/format";
import { firstParam } from "@/lib/search";
import { PageHeader, PageSkeleton } from "@/components/ui/card";
import { InvoiceForm } from "../invoice-form";
import { loadInvoiceFormData } from "../form-data";

export const metadata: Metadata = { title: "Create invoice" };

export default function NewInvoicePage(props: PageProps<"/invoices/new">) {
  return (
    <>
      <PageHeader title="Create"
        accent="invoice" description="Totals are calculated automatically. The invoice number is assigned when you issue it." />
      <Suspense fallback={<PageSkeleton rows={10} />}>
        <NewInvoiceContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function NewInvoiceContent({ searchParams }: { searchParams: PageProps<"/invoices/new">["searchParams"] }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const data = await loadInvoiceFormData(supabase);
  const today = todayJakarta();
  const preselect = firstParam(sp.customer);
  const customerId = preselect && data.customers.some((c) => c.id === preselect) ? preselect : "";

  return (
    <InvoiceForm
      customers={data.customers}
      services={data.services}
      paymentTermsDays={data.paymentTermsDays}
      requestId={crypto.randomUUID()}
      initial={{
        invoice_id: null,
        customer_id: customerId,
        invoice_date: today,
        due_date: addDays(today, data.paymentTermsDays),
        discount_amount: "",
        notes: "",
        terms_and_conditions: data.defaultTerms,
        items: [],
      }}
    />
  );
}
