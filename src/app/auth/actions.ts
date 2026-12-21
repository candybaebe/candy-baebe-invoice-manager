"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

export type LoginState = { error?: string; email?: string } | undefined;

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error || !data.user) {
    // Say exactly what went wrong so setup problems (wrong key/URL, unconfirmed email) are visible.
    console.error("Sign-in failed", { code: error?.code, status: error?.status, message: error?.message });
    const code = error?.code ?? "";
    if (code === "invalid_credentials") return { error: "Incorrect email or password.", email };
    if (code === "email_not_confirmed") return { error: "This email isn't confirmed yet. Confirm the user in Supabase (Authentication > Users).", email };
    if (error?.status === 401 || /api key/i.test(error?.message ?? "")) {
      return { error: "The app can't connect to Supabase: the API key is wrong. Check NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in Vercel.", email };
    }
    if (error?.name === "AuthRetryableFetchError" || error?.status === 0 || !error?.status) {
      return { error: "The app can't reach Supabase. Check NEXT_PUBLIC_SUPABASE_URL in Vercel.", email };
    }
    return { error: `Sign-in failed (${error?.status ?? "?"} ${code || "error"}): ${error?.message ?? "unknown error"}`, email };
  }

  const { data: member } = await supabase.from("app_members").select("role").eq("user_id", data.user.id).maybeSingle();
  if (!member) {
    await supabase.auth.signOut();
    return { error: "This account has not been given access to Candy_baebe yet.", email };
  }

  // Only allow internal relative redirects.
  const next = parsed.data.next && /^\/(?!\/)/.test(parsed.data.next) ? parsed.data.next : "/";
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
