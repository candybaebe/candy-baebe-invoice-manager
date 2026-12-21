"use server";
import { dbErrorMessage, getAuthorisedClient } from "@/lib/auth";
import { refreshAll } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { fieldErrors, settingsSchema } from "@/lib/validation";

export async function saveSettings(input: unknown): Promise<ActionResult> {
  const auth = await getAuthorisedClient();
  if (!auth) return { ok: false, error: "Your session has expired. Please sign in again." };
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { data: profile } = await auth.supabase.from("profiles").select("id").limit(1).maybeSingle();
  if (!profile) return { ok: false, error: "Business profile not found. Run the database migrations first." };

  const { error } = await auth.supabase.from("profiles").update(parsed.data).eq("id", profile.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  refreshAll();
  return { ok: true, message: "Settings saved. New invoices will use these details." };
}
