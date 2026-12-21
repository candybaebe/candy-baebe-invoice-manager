import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export interface SessionUser {
  id: string;
  email: string | null;
  role: "owner" | "staff";
}

/**
 * Data-access-layer guard: verifies the JWT with Supabase and checks that the
 * user is an authorised member of the business. Redirects otherwise.
 */
export async function requireUser(): Promise<{ user: SessionUser; supabase: Awaited<ReturnType<typeof createClient>> }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) redirect("/login");

  const { data: member } = await supabase
    .from("app_members")
    .select("role")
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (!member) redirect("/login?error=not_authorised");

  return {
    supabase,
    user: { id: claims.sub, email: (claims.email as string | undefined) ?? null, role: member.role },
  };
}

/** Same check for server actions / route handlers: returns null instead of redirecting. */
export async function getAuthorisedClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (!sub) return null;
  const { data: member } = await supabase.from("app_members").select("role").eq("user_id", sub).maybeSingle();
  if (!member) return null;
  return { supabase, userId: sub };
}

/** Maps Postgres / PostgREST errors to friendly text. */
export function dbErrorMessage(error: { code?: string; message?: string; hint?: string } | null | undefined): string {
  if (!error) return "Something went wrong";
  switch (error.code) {
    case "42501":
      return "You are not authorised to do this.";
    case "23505":
      return "A record with the same value already exists.";
    case "23503":
      return "This record is used elsewhere and cannot be removed.";
    case "23514":
      return "Some values are not valid.";
    case "22023":
    case "P0001":
    case "P0002":
      return error.message ?? "Request rejected";
    default:
      return error.message ?? "Something went wrong";
  }
}
