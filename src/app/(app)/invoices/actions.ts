"use server";
import { dbErrorMessage, getAuthorisedClient } from "@/lib/auth";
import { refreshAll } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { fieldErrors, invoiceSchema } from "@/lib/validation";

export async function saveInvoice(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;

  // One database transaction: validates, recomputes totals, writes items and (optionally) issues.
  const { data, error } = await auth.supabase.rpc("save_invoice", {
    p_invoice_id: v.invoice_id,
    p_customer_id: v.customer_id,
    p_invoice_date: v.invoice_date,
    p_due_date: v.due_date,
    p_discount_amount: v.discount_amount,
    p_notes: v.notes,
    p_terms: v.terms_and_conditions,
    p_items: v.items.map((i) => ({
      service_id: i.service_id,
      description: i.description,
      quantity: i.quantity,
      unit_price: i.unit_price,
    })),
    p_issue: v.issue,
    p_client_request_id: v.invoice_id ? null : v.client_request_id,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, data: { id: data as string }, message: v.issue ? "Invoice issued" : "Draft saved" };
}

export async function issueInvoice(id: string): Promise<ActionResult<{ number: string }>> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { data, error } = await auth.supabase.rpc("issue_invoice", { p_invoice_id: id });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, data: { number: data as string }, message: `Invoice ${data} issued` };
}

export async function deleteDraftInvoice(id: string): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { error } = await auth.supabase.rpc("delete_draft_invoice", { p_invoice_id: id });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, message: "Draft deleted" };
}
