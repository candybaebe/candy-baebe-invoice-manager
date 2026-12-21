import type { NextRequest } from "next/server";
import { getAuthorisedClient } from "@/lib/auth";
import { pdfFilename, type InvoicePdfData } from "@/lib/pdf/invoice-document";
import { loadLogo, renderInvoicePdf } from "@/lib/pdf/render";
import type { Invoice, InvoiceItem, Payment } from "@/lib/types";

/**
 * Streams the PDF of an issued invoice, built only from saved database data
 * (the snapshot frozen at issuance + recorded payments).
 * ?download=1 forces a download; otherwise it opens inline for preview/print.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/invoices/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const auth = await getAuthorisedClient();
  if (!auth) return new Response("Not signed in", { status: 401 });
  const { supabase } = auth;

  const [{ data: inv }, { data: overview }, { data: items }, { data: payments }] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", id).maybeSingle(),
    supabase.from("invoice_overview").select("status").eq("id", id).maybeSingle(),
    supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("payments").select("*").eq("invoice_id", id).order("payment_date").order("created_at"),
  ]);
  if (!inv) return new Response("Not found", { status: 404 });
  const invoice = inv as Invoice;
  if (invoice.status === "draft" || !invoice.invoice_number || !invoice.customer_snapshot || !invoice.business_snapshot) {
    return new Response("Only issued invoices can be exported as PDF.", { status: 409 });
  }

  const data: InvoicePdfData = {
    invoice_number: invoice.invoice_number,
    invoice_date: invoice.invoice_date,
    due_date: invoice.due_date,
    status: (overview?.status ?? invoice.status) as Invoice["status"],
    currency: invoice.currency,
    subtotal: Number(invoice.subtotal),
    discount_amount: Number(invoice.discount_amount),
    total_amount: Number(invoice.total_amount),
    amount_paid: Number(invoice.amount_paid),
    balance_due: Number(invoice.balance_due),
    notes: invoice.notes,
    terms_and_conditions: invoice.terms_and_conditions,
    customer: invoice.customer_snapshot,
    business: invoice.business_snapshot,
    items: ((items ?? []) as InvoiceItem[]).map((i) => ({
      description: i.description,
      service_name: i.service_name,
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
      line_total: Number(i.line_total),
    })),
    payments: ((payments ?? []) as Payment[]).map((p) => ({
      payment_date: p.payment_date,
      amount: Number(p.amount),
      payment_method: p.payment_method,
      payment_reference: p.payment_reference,
    })),
    logo: await loadLogo(invoice.business_snapshot.logo_url),
  };

  const pdf = await renderInvoicePdf(data);
  const filename = pdfFilename(invoice.business_snapshot.business_name || "Candy_baebe", invoice.invoice_number);
  const download = request.nextUrl.searchParams.get("download") === "1";

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
