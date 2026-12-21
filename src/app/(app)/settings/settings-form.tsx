"use client";
import { useState, useTransition } from "react";
import type { Profile } from "@/lib/types";
import { fieldErrors, settingsSchema } from "@/lib/validation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { saveSettings } from "./actions";

const KEYS = [
  "business_name",
  "business_email",
  "business_phone",
  "business_address",
  "bank_name",
  "bank_account_name",
  "bank_account_number",
  "ewallet_provider",
  "ewallet_number",
  "default_payment_terms_days",
  "default_terms_and_conditions",
  "invoice_footer",
  "default_currency",
  "invoice_prefix",
  "invoice_number_padding",
] as const;

export function SettingsForm({ profile, year }: { profile: Profile; year: number }) {
  const [logoUrl, setLogoUrl] = useState(profile.logo_url ?? "");
  const [uploading, setUploading] = useState(false);
  const [prefix, setPrefix] = useState(profile.invoice_prefix);
  const [padding, setPadding] = useState(String(profile.invoice_number_padding));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  async function onLogo(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setErrors((e) => ({ ...e, logo_url: "Use a PNG or JPG image" }));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrors((e) => ({ ...e, logo_url: "Logo must be under 2 MB" }));
      return;
    }
    setUploading(true);
    try {
      const supabase = createClient();
      const ext = file.type === "image/png" ? "png" : "jpg";
      const path = `logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("branding").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("branding").getPublicUrl(path);
      setLogoUrl(data.publicUrl);
      setErrors((e) => ({ ...e, logo_url: "" }));
      toast("success", "Logo uploaded. Save settings to apply it.");
    } catch (err) {
      setErrors((e) => ({ ...e, logo_url: err instanceof Error ? err.message : "Upload failed" }));
    } finally {
      setUploading(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    const input: Record<string, unknown> = Object.fromEntries(KEYS.map((k) => [k, String(fd.get(k) ?? "")]));
    input.logo_url = logoUrl;
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setErrors({});
    setFormError(null);
    startTransition(async () => {
      const res = await saveSettings(input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast("success", res.message ?? "Saved");
    });
  }

  const pad = Math.min(8, Math.max(3, Number(padding) || 4));
  const preview = `${(prefix || "INV").toUpperCase()}-${year}-${"1".padStart(pad, "0")}`;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {formError && <FormMessage kind="error">{formError}</FormMessage>}

      <Card>
        <CardHeader title="Business profile" description="Printed on every new invoice." />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <Field label="Business name" htmlFor="business_name" required error={errors.business_name}>
            <Input id="business_name" name="business_name" defaultValue={profile.business_name} />
          </Field>
          <Field label="Business email" htmlFor="business_email" error={errors.business_email}>
            <Input id="business_email" name="business_email" type="email" defaultValue={profile.business_email ?? ""} />
          </Field>
          <Field label="Business phone" htmlFor="business_phone" error={errors.business_phone}>
            <Input id="business_phone" name="business_phone" defaultValue={profile.business_phone ?? ""} />
          </Field>
          <Field label="Business address" htmlFor="business_address" error={errors.business_address}>
            <Textarea id="business_address" name="business_address" rows={2} defaultValue={profile.business_address ?? ""} />
          </Field>
          <Field label="Logo" htmlFor="logo" error={errors.logo_url} hint="PNG or JPG, under 2 MB. Square works best." className="md:col-span-2">
            <div className="flex flex-wrap items-center gap-4">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- user-uploaded logo from Supabase Storage
                <img src={logoUrl} alt="Business logo" className="h-14 w-14 rounded-xl border border-line object-contain" />
              ) : (
                <div className="grid h-14 w-14 place-items-center rounded-xl bg-blush-50 text-xs text-muted">No logo</div>
              )}
              <Input id="logo" type="file" accept="image/png,image/jpeg" onChange={(e) => onLogo(e.target.files?.[0])} disabled={uploading} className="max-w-xs py-2" />
              {logoUrl && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setLogoUrl("")}>
                  Remove logo
                </Button>
              )}
              {uploading && <span className="text-xs text-muted">Uploading…</span>}
            </div>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Payment details" description="Leave blank until you're ready. Nothing is pre-filled." />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <Field label="Bank name" htmlFor="bank_name" error={errors.bank_name}>
            <Input id="bank_name" name="bank_name" defaultValue={profile.bank_name ?? ""} placeholder="e.g. BCA" />
          </Field>
          <Field label="Account name" htmlFor="bank_account_name" error={errors.bank_account_name}>
            <Input id="bank_account_name" name="bank_account_name" defaultValue={profile.bank_account_name ?? ""} />
          </Field>
          <Field label="Account number" htmlFor="bank_account_number" error={errors.bank_account_number}>
            <Input id="bank_account_number" name="bank_account_number" defaultValue={profile.bank_account_number ?? ""} />
          </Field>
          <Field label="E-wallet provider" htmlFor="ewallet_provider" error={errors.ewallet_provider}>
            <Input id="ewallet_provider" name="ewallet_provider" defaultValue={profile.ewallet_provider ?? ""} placeholder="e.g. GoPay, OVO, DANA" />
          </Field>
          <Field label="E-wallet number" htmlFor="ewallet_number" error={errors.ewallet_number}>
            <Input id="ewallet_number" name="ewallet_number" defaultValue={profile.ewallet_number ?? ""} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Invoice defaults" />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <Field label="Default payment terms (days)" htmlFor="default_payment_terms_days" required error={errors.default_payment_terms_days} hint="Due date = invoice date + this many days">
            <Input id="default_payment_terms_days" name="default_payment_terms_days" inputMode="numeric" defaultValue={profile.default_payment_terms_days} />
          </Field>
          <Field label="Default currency" htmlFor="default_currency" required error={errors.default_currency} hint="IDR (Indonesian Rupiah)">
            <Input id="default_currency" name="default_currency" defaultValue={profile.default_currency} maxLength={3} />
          </Field>
          <div />
          <Field label="Invoice prefix" htmlFor="invoice_prefix" required error={errors.invoice_prefix}>
            <Input id="invoice_prefix" name="invoice_prefix" value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase())} maxLength={10} />
          </Field>
          <Field label="Number digits" htmlFor="invoice_number_padding" required error={errors.invoice_number_padding}>
            <Input id="invoice_number_padding" name="invoice_number_padding" inputMode="numeric" value={padding} onChange={(e) => setPadding(e.target.value)} />
          </Field>
          <Field label="Next number looks like" hint="Numbering restarts at 0001 each year.">
            <p className="flex h-10 items-center rounded-lg bg-blush-50 px-3 font-mono text-sm text-blush-700">{preview}</p>
          </Field>
          <Field label="Default terms and conditions" htmlFor="default_terms_and_conditions" error={errors.default_terms_and_conditions} className="md:col-span-3">
            <Textarea id="default_terms_and_conditions" name="default_terms_and_conditions" rows={4} defaultValue={profile.default_terms_and_conditions ?? ""} />
          </Field>
          <Field label="Invoice footer message" htmlFor="invoice_footer" error={errors.invoice_footer} className="md:col-span-3">
            <Input id="invoice_footer" name="invoice_footer" defaultValue={profile.invoice_footer ?? ""} />
          </Field>
        </div>
      </Card>

      <div className="flex items-center justify-end gap-3">
        <p className="text-xs text-muted">Already-issued invoices keep the details they were issued with.</p>
        <Button type="submit" loading={pending} disabled={uploading}>
          Save settings
        </Button>
      </div>
    </form>
  );
}
