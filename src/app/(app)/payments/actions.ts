"use server";
import { dbErrorMessage, getAuthorisedClient } from "@/lib/auth";
import { refreshAll } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { fieldErrors, paymentSchema } from "@/lib/validation";

export async function recordPayment(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const v = parsed.data;

  // Locks the invoice row, checks the balance and inserts in one transaction.
  const { data, error } = await auth.supabase.rpc("record_payment", {
    p_invoice_id: v.invoice_id,
    p_payment_date: v.payment_date,
    p_amount: v.amount,
    p_payment_method: v.payment_method,
    p_payment_reference: v.payment_reference,
    p_notes: v.notes,
    p_allow_overpayment: v.allow_overpayment,
    p_client_request_id: v.client_request_id,
  });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error),
      code: error.hint === "OVERPAYMENT" ? "OVERPAYMENT" : undefined,
    };
  }
  refreshAll();
  return { ok: true, data: { id: data as string }, message: "Payment recorded" };
}

export async function deletePayment(id: string): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { error } = await auth.supabase.rpc("delete_payment", { p_payment_id: id });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, message: "Payment deleted. Balance recalculated." };
}
