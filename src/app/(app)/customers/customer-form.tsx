"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Customer } from "@/lib/types";
import { customerSchema, fieldErrors } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { saveCustomer } from "./actions";

export function CustomerForm({ customer, onDone }: { customer?: Customer; onDone?: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    const input = Object.fromEntries(["customer_name", "email", "phone", "address", "notes"].map((k) => [k, String(fd.get(k) ?? "")]));
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    startTransition(async () => {
      const res = await saveCustomer(customer?.id ?? null, input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast("success", res.message ?? "Saved");
      if (onDone) onDone();
      else router.push(`/customers/${res.data!.id}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {formError && <FormMessage kind="error">{formError}</FormMessage>}
      <Field label="Customer name" htmlFor="customer_name" required error={errors.customer_name}>
        <Input id="customer_name" name="customer_name" defaultValue={customer?.customer_name} aria-invalid={!!errors.customer_name} autoFocus={!customer} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input id="email" name="email" type="email" defaultValue={customer?.email ?? ""} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Phone / WhatsApp" htmlFor="phone" error={errors.phone}>
          <Input id="phone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} aria-invalid={!!errors.phone} />
        </Field>
      </div>
      <Field label="Address" htmlFor="address" error={errors.address}>
        <Textarea id="address" name="address" rows={2} defaultValue={customer?.address ?? ""} />
      </Field>
      <Field label="Notes" htmlFor="notes" error={errors.notes} hint="Passport expiry, preferred contact time, etc.">
        <Textarea id="notes" name="notes" rows={3} defaultValue={customer?.notes ?? ""} />
      </Field>
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button type="button" variant="secondary" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={pending}>
          {customer ? "Save changes" : "Add customer"}
        </Button>
      </div>
    </form>
  );
}
