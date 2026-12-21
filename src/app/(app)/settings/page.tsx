import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { todayJakarta } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { PageHeader, PageSkeleton } from "@/components/ui/card";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Business"
        accent="settings" description="Business details, payment information and invoice defaults." />
      <Suspense fallback={<PageSkeleton rows={10} />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("profiles").select("*").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Business profile row is missing. Run the database migrations.");
  return <SettingsForm profile={data as Profile} year={Number(todayJakarta().slice(0, 4))} />;
}
