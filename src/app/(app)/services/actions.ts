"use server";
import { dbErrorMessage, getAuthorisedClient } from "@/lib/auth";
import { refreshAll } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { fieldErrors, serviceSchema } from "@/lib/validation";

export async function saveService(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const query = id
    ? auth.supabase.from("services").update(parsed.data).eq("id", id).select("id").single()
    : auth.supabase.from("services").insert(parsed.data).select("id").single();
  const { data, error } = await query;
  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: "A service with this name already exists.", fieldErrors: { service_name: "Name already used" } };
    }
    return { ok: false, error: dbErrorMessage(error) };
  }
  refreshAll();
  return { ok: true, data: { id: data.id }, message: id ? "Service updated" : "Service created" };
}

export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { error } = await auth.supabase.from("services").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, message: active ? "Service activated" : "Service deactivated" };
}

export async function deleteService(id: string): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const { error } = await auth.supabase.from("services").delete().eq("id", id);
  if (error) {
    return {
      ok: false,
      error: error.code === "23503" ? "This service is used on invoices. Deactivate it instead." : dbErrorMessage(error),
    };
  }
  refreshAll();
  return { ok: true, message: "Service deleted" };
}
