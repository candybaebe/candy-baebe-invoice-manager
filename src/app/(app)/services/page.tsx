import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { Service } from "@/lib/types";
import { PageHeader, PageSkeleton } from "@/components/ui/card";
import { ServicesManager } from "./services-manager";

export const metadata: Metadata = { title: "Services & Pricing" };

export default function ServicesPage() {
  return (
    <>
      <PageHeader title="Services &"
        accent="pricing" description="Your service catalogue and default prices in IDR." />
      <Suspense fallback={<PageSkeleton />}>
        <ServicesContent />
      </Suspense>
    </>
  );
}

async function ServicesContent() {
  const { supabase } = await requireUser();
  const [{ data, error }, { data: usedRows }] = await Promise.all([
    supabase.from("services").select("*").order("is_active", { ascending: false }).order("service_name"),
    supabase.from("invoice_items").select("service_id").not("service_id", "is", null),
  ]);
  if (error) throw new Error(error.message);
  const usedIds = [...new Set((usedRows ?? []).map((r) => r.service_id as string))];
  return <ServicesManager services={(data ?? []) as Service[]} usedIds={usedIds} />;
}
