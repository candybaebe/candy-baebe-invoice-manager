"use server";
import { dbErrorMessage, getAuthorisedClient } from "@/lib/auth";
import { refreshAll } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { customerSchema, fieldErrors } from "@/lib/validation";

export async function saveCustomer(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const query = id
    ? auth.supabase.from("customers").update(parsed.data).eq("id", id).select("id").single()
    : auth.supabase.from("customers").insert(parsed.data).select("id").single();
  const { data, error } = await query;
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, data: { id: data.id }, message: id ? "Customer updated" : "Customer added" };
}

export async function setCustomerArchived(id: string, archived: boolean): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { error } = await auth.supabase
    .from("customers")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, message: archived ? "Customer archived" : "Customer restored" };
}

/** Hard delete only when no invoice references the customer; otherwise archive instead. */
export async function deleteCustomer(id: string): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { count, error: countError } = await auth.supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", id);
  if (countError) return { ok: false, error: dbErrorMessage(countError) };
  if ((count ?? 0) > 0) {
    return { ok: false, error: "This customer has invoices, so they can't be deleted. Archive them instead." };
  }
  const { error } = await auth.supabase.from("customers").delete().eq("id", id);
  if (error) {
    return {
      ok: false,
      error: error.code === "23503" ? "This customer has invoices, so they can't be deleted. Archive them instead." : dbErrorMessage(error),
    };
  }
  refreshAll();
  return { ok: true, message: "Customer deleted" };
}
