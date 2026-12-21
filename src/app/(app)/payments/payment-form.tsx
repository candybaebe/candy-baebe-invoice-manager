"use client";
import { useState, useTransition } from "react";
import { formatIDR, round2 } from "@/lib/format";
import { fieldErrors, money, paymentSchema } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { recordPayment } from "./actions";

export function PaymentForm({
  invoiceId,
  balanceDue,
  today,
  requestId,
  onDone,
}: {
  invoiceId: string;
  balanceDue: number;
  today: string;
  requestId: string;
  onDone?: () => void;
}) {
  const outstanding = Math.max(0, balanceDue);
  const [amount, setAmount] = useState(outstanding > 0 ? String(outstanding) : "");
  const [allowOver, setAllowOver] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [reqId, setReqId] = useState(requestId);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const parsedAmount = money.safeParse(amount);
  const amountValue = parsedAmount.success ? parsedAmount.data : 0;
  const excess = round2(amountValue - outstanding);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    const input = {
      invoice_id: invoiceId,
      payment_date: String(fd.get("payment_date") ?? ""),
      amount,
      payment_method: String(fd.get("payment_method") ?? ""),
      payment_reference: String(fd.get("payment_reference") ?? ""),
      notes: String(fd.get("notes") ?? ""),
      allow_overpayment: allowOver,
      client_request_id: reqId,
    };
    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (excess > 0 && !allowOver) {
      setErrors({ amount: `This is ${formatIDR(excess)} more than the outstanding balance.` });
      return;
    }
    setErrors({});
    setFormError(null);
    const form = e.currentTarget;
    startTransition(async () => {
      const res = await recordPayment(input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast("success", "Payment recorded");
      form.reset();
      setAmount("");
      setAllowOver(false);
      setReqId(crypto.randomUUID());
      onDone?.();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {formError && <FormMessage kind="error">{formError}</FormMessage>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (IDR)" htmlFor="amount" required error={errors.amount} hint={`Outstanding: ${formatIDR(outstanding)}`}>
          <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
        </Field>
        <Field label="Payment date" htmlFor="payment_date" required error={errors.payment_date}>
          <Input id="payment_date" name="payment_date" type="date" defaultValue={today} />
        </Field>
        <Field label="Method" htmlFor="payment_method" required error={errors.payment_method}>
          <Select id="payment_method" name="payment_method" defaultValue="bank_transfer">
            <option value="bank_transfer">Bank transfer</option>
            <option value="e_wallet">E-wallet</option>
          </Select>
        </Field>
        <Field label="Reference" htmlFor="payment_reference" error={errors.payment_reference} hint="Transfer ID or e-wallet ref">
          <Input id="payment_reference" name="payment_reference" />
        </Field>
      </div>
      <Field label="Notes" htmlFor="pnotes" error={errors.notes}>
        <Textarea id="pnotes" name="notes" rows={2} />
      </Field>
      {excess > 0 && (
        <label className="flex items-start gap-2 rounded-lg bg-warning-bg px-3 py-2 text-sm text-warning">
          <input type="checkbox" checked={allowOver} onChange={(e) => setAllowOver(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>
            Record as an <strong>overpayment</strong>. The customer will have paid {formatIDR(excess)} more than the invoice total, and the invoice will show
            the excess.
          </span>
        </label>
      )}
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button type="button" variant="secondary" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={pending}>
          Record payment
        </Button>
      </div>
    </form>
  );
}
