import "server-only";
import type { requireUser } from "@/lib/auth";
import { formatMonth, METHOD_LABEL, STATUS_LABEL } from "@/lib/format";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

export const REPORTS = {
  monthly: "Monthly revenue",
  status: "Invoices by status",
  services: "Revenue by service",
  customers: "Customer transactions",
  payments: "Received payments",
} as const;
export type ReportKey = keyof typeof REPORTS;

export interface ReportTable {
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

export async function getMonthly(supabase: Supabase, from: string, to: string) {
  const data = check(await supabase.rpc("monthly_summary", { p_from: from, p_to: to })) as Array<{
    month: string; invoiced: number; received: number; invoice_count: number; payment_count: number;
  }>;
  return data.map((r) => ({ ...r, invoiced: Number(r.invoiced), received: Number(r.received) }));
}

export async function getStatusCounts(supabase: Supabase, from: string, to: string) {
  return (check(await supabase.rpc("status_counts", { p_from: from, p_to: to })) as Array<{
    status: string; invoice_count: number; total_amount: number; balance_due: number;
  }>).map((r) => ({ ...r, total_amount: Number(r.total_amount), balance_due: Number(r.balance_due) }));
}

export async function getRevenueByService(supabase: Supabase, from: string, to: string) {
  return (check(await supabase.rpc("revenue_by_service", { p_from: from, p_to: to })) as Array<{
    service_name: string; line_count: number; quantity: number; gross_amount: number; net_amount: number;
  }>).map((r) => ({ ...r, gross_amount: Number(r.gross_amount), net_amount: Number(r.net_amount), quantity: Number(r.quantity) }));
}

export async function getCustomerSummary(supabase: Supabase, from: string, to: string) {
  return (check(await supabase.rpc("customer_summary", { p_from: from, p_to: to })) as Array<{
    customer_id: string; customer_name: string; invoice_count: number; invoiced: number; paid: number; outstanding: number; last_invoice_date: string;
  }>).map((r) => ({ ...r, invoiced: Number(r.invoiced), paid: Number(r.paid), outstanding: Number(r.outstanding) }));
}

export async function getPayments(supabase: Supabase, from: string, to: string) {
  const data = check(
    await supabase
      .from("payments")
      .select("payment_date, amount, payment_method, payment_reference, notes, invoices(invoice_number, customer_snapshot)")
      .gte("payment_date", from)
      .lte("payment_date", to)
      .order("payment_date"),
  ) as unknown as Array<{
    payment_date: string; amount: number; payment_method: "bank_transfer" | "e_wallet"; payment_reference: string | null; notes: string | null;
    invoices: { invoice_number: string; customer_snapshot: { customer_name: string } | null } | null;
  }>;
  return data.map((p) => ({ ...p, amount: Number(p.amount) }));
}

export async function buildReportTable(supabase: Supabase, key: ReportKey, from: string, to: string): Promise<ReportTable> {
  switch (key) {
    case "monthly": {
      const d = await getMonthly(supabase, from, to);
      return {
        headers: ["Month", "Invoiced (IDR)", "Cash received (IDR)", "Invoices issued", "Payments"],
        rows: d.map((r) => [formatMonth(r.month), r.invoiced, r.received, r.invoice_count, r.payment_count]),
      };
    }
    case "status": {
      const d = await getStatusCounts(supabase, from, to);
      return {
        headers: ["Status", "Invoices", "Total amount (IDR)", "Outstanding (IDR)"],
        rows: d.map((r) => [STATUS_LABEL[r.status] ?? r.status, r.invoice_count, r.total_amount, r.balance_due]),
      };
    }
    case "services": {
      const d = await getRevenueByService(supabase, from, to);
      return {
        headers: ["Service", "Line items", "Quantity", "Gross (IDR)", "Net after discounts (IDR)"],
        rows: d.map((r) => [r.service_name, r.line_count, r.quantity, r.gross_amount, r.net_amount]),
      };
    }
    case "customers": {
      const d = await getCustomerSummary(supabase, from, to);
      return {
        headers: ["Customer", "Invoices", "Invoiced (IDR)", "Paid (IDR)", "Outstanding (IDR)", "Last invoice"],
        rows: d.map((r) => [r.customer_name, r.invoice_count, r.invoiced, r.paid, r.outstanding, r.last_invoice_date]),
      };
    }
    case "payments": {
      const d = await getPayments(supabase, from, to);
      return {
        headers: ["Date", "Invoice", "Customer", "Method", "Reference", "Amount (IDR)", "Notes"],
        rows: d.map((p) => [
          p.payment_date,
          p.invoices?.invoice_number ?? "",
          p.invoices?.customer_snapshot?.customer_name ?? "",
          METHOD_LABEL[p.payment_method],
          p.payment_reference,
          p.amount,
          p.notes,
        ]),
      };
    }
  }
}
