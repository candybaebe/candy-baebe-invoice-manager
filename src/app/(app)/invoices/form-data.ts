import "server-only";
import type { requireUser } from "@/lib/auth";
import type { FormCustomer, FormService } from "./invoice-form";

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

export async function loadInvoiceFormData(supabase: Supabase) {
  const [customers, services, profile] = await Promise.all([
    supabase.from("customers").select("id, customer_name, email").is("archived_at", null).order("customer_name"),
    supabase.from("services").select("id, service_name, description, default_price, is_active").order("service_name"),
    supabase.from("profiles").select("default_payment_terms_days, default_terms_and_conditions").limit(1).maybeSingle(),
  ]);
  if (customers.error) throw new Error(customers.error.message);
  if (services.error) throw new Error(services.error.message);
  return {
    customers: (customers.data ?? []) as FormCustomer[],
    services: (services.data ?? []).map((s) => ({ ...s, default_price: Number(s.default_price) })) as FormService[],
    paymentTermsDays: profile.data?.default_payment_terms_days ?? 7,
    defaultTerms: profile.data?.default_terms_and_conditions ?? "",
  };
}
