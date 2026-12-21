"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatIDR, round2 } from "@/lib/format";
import { fieldErrors, invoiceSchema, money } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { icons } from "@/components/layout/icons";
import { saveInvoice } from "./actions";

export interface FormCustomer {
  id: string;
  customer_name: string;
  email: string | null;
}
export interface FormService {
  id: string;
  service_name: string;
  description: string | null;
  default_price: number;
  is_active: boolean;
}
interface Line {
  key: string;
  service_id: string;
  description: string;
  quantity: string;
  unit_price: string;
}
export interface InvoiceFormInitial {
  invoice_id: string | null;
  customer_id: string;
  invoice_date: string;
  due_date: string;
  discount_amount: string;
  notes: string;
  terms_and_conditions: string;
  items: Omit<Line, "key">[];
}

function parseMoney(v: string): number | null {
  const r = money.safeParse(v);
  return r.success ? r.data : null;
}
function parseQty(v: string): number | null {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

let keySeq = 0;
const newKey = () => `l${++keySeq}`;

export function InvoiceForm({
  customers,
  services,
  initial,
  requestId,
  paymentTermsDays,
}: {
  customers: FormCustomer[];
  services: FormService[];
  initial: InvoiceFormInitial;
  requestId: string;
  paymentTermsDays: number;
}) {
  const [customerId, setCustomerId] = useState(initial.customer_id);
  const [invoiceDate, setInvoiceDate] = useState(initial.invoice_date);
  const [dueDate, setDueDate] = useState(initial.due_date);
  const [discount, setDiscount] = useState(initial.discount_amount);
  const [notes, setNotes] = useState(initial.notes);
  const [terms, setTerms] = useState(initial.terms_and_conditions);
  const [lines, setLines] = useState<Line[]>(() =>
    (initial.items.length ? initial.items : [{ service_id: "", description: "", quantity: "1", unit_price: "" }]).map((l) => ({
      ...l,
      key: newKey(),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const router = useRouter();
  const toast = useToast();
  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);

  const lineTotals = lines.map((l) => {
    const q = parseQty(l.quantity);
    const p = parseMoney(l.unit_price);
    return q !== null && p !== null ? round2(q * p) : 0;
  });
  const subtotal = round2(lineTotals.reduce((a, b) => a + b, 0));
  const discountValue = discount.trim() === "" ? 0 : parseMoney(discount) ?? 0;
  const total = round2(subtotal - discountValue);

  function update(key: string, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function chooseService(key: string, serviceId: string) {
    const s = serviceById.get(serviceId);
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        if (!s) return { ...l, service_id: "" };
        const prev = l.service_id ? serviceById.get(l.service_id) : undefined;
        const descriptionUntouched = !l.description || l.description === prev?.service_name;
        const priceUntouched = !l.unit_price || (prev && parseMoney(l.unit_price) === Number(prev.default_price));
        return {
          ...l,
          service_id: s.id,
          description: descriptionUntouched ? s.service_name : l.description,
          unit_price: priceUntouched && Number(s.default_price) > 0 ? String(Number(s.default_price)) : l.unit_price,
        };
      }),
    );
  }

  function onInvoiceDateChange(v: string) {
    // Keep the due date following the default payment terms until the user edits it.
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split("-").map(Number);
      const autoDue = new Date(Date.UTC(y, m - 1, d + paymentTermsDays)).toISOString().slice(0, 10);
      const [py, pm, pd] = invoiceDate.split("-").map(Number);
      const prevAuto = new Date(Date.UTC(py, pm - 1, pd + paymentTermsDays)).toISOString().slice(0, 10);
      if (!dueDate || dueDate === prevAuto) setDueDate(autoDue);
    }
    setInvoiceDate(v);
  }

  function submit(issue: boolean) {
    if (pending || submitting.current) return;
    const input = {
      invoice_id: initial.invoice_id,
      customer_id: customerId,
      invoice_date: invoiceDate,
      due_date: dueDate,
      discount_amount: discount.trim() === "" ? "0" : discount,
      notes,
      terms_and_conditions: terms,
      items: lines.map((l) => ({
        service_id: l.service_id || null,
        description: l.description,
        quantity: l.quantity,
        unit_price: l.unit_price,
      })),
      issue,
      client_request_id: requestId,
    };
    const parsed = invoiceSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setErrors({});
    setFormError(null);
    submitting.current = true;
    startTransition(async () => {
      const res = await saveInvoice(input);
      if (!res.ok) {
        submitting.current = false;
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast("success", res.message ?? "Saved");
      router.push(`/invoices/${res.data!.id}`);
    });
  }

  const selectedServiceIds = new Set(lines.map((l) => l.service_id));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-6"
      noValidate
    >
      {formError && <FormMessage kind="error">{formError}</FormMessage>}

      <Card>
        <CardHeader title="Customer & dates" />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          <Field label="Customer" htmlFor="customer_id" required error={errors.customer_id} className="md:col-span-3 lg:col-span-1">
            <Select id="customer_id" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-invalid={!!errors.customer_id}>
              <option value="">Select a customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customer_name}
                  {c.email ? ` · ${c.email}` : ""}
                </option>
              ))}
            </Select>
            {customers.length === 0 && (
              <p className="text-xs text-muted">
                No customers yet. <Link className="text-blush-700 underline" href="/customers/new">Add one first</Link>.
              </p>
            )}
          </Field>
          <Field label="Invoice date" htmlFor="invoice_date" required error={errors.invoice_date}>
            <Input id="invoice_date" type="date" value={invoiceDate} onChange={(e) => onInvoiceDateChange(e.target.value)} aria-invalid={!!errors.invoice_date} />
          </Field>
          <Field label="Due date" htmlFor="due_date" required error={errors.due_date}>
            <Input id="due_date" type="date" value={dueDate} min={invoiceDate} onChange={(e) => setDueDate(e.target.value)} aria-invalid={!!errors.due_date} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Line items" description="Prices are copied onto this invoice. Changing them here doesn't change your price list." />
        <div className="divide-y divide-line">
          {lines.map((l, idx) => {
            const p = `items.${idx}`;
            return (
              <div key={l.key} className="grid gap-3 p-5 md:grid-cols-12 md:items-start">
                <Field label="Service" htmlFor={`${l.key}-svc`} className="md:col-span-3">
                  <Select id={`${l.key}-svc`} value={l.service_id} onChange={(e) => chooseService(l.key, e.target.value)}>
                    <option value="">Custom item</option>
                    {services
                      .filter((s) => s.is_active || selectedServiceIds.has(s.id))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.service_name}
                          {!s.is_active ? " (inactive)" : ""}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="Description" htmlFor={`${l.key}-desc`} required error={errors[`${p}.description`]} className="md:col-span-4">
                  <Input id={`${l.key}-desc`} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} aria-invalid={!!errors[`${p}.description`]} placeholder="e.g. Japan tourist visa, 2 pax" />
                </Field>
                <Field label="Qty" htmlFor={`${l.key}-qty`} required error={errors[`${p}.quantity`]} className="md:col-span-1">
                  <Input id={`${l.key}-qty`} inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} aria-invalid={!!errors[`${p}.quantity`]} />
                </Field>
                <Field label="Unit price (IDR)" htmlFor={`${l.key}-price`} required error={errors[`${p}.unit_price`]} className="md:col-span-2">
                  <Input id={`${l.key}-price`} inputMode="decimal" value={l.unit_price} onChange={(e) => update(l.key, { unit_price: e.target.value })} aria-invalid={!!errors[`${p}.unit_price`]} placeholder="0" />
                </Field>
                <div className="flex items-end justify-between gap-2 md:col-span-2 md:flex-col md:items-end">
                  <div className="text-right">
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">Line total</p>
                    <p className="mt-2.5 text-sm font-medium tabular-nums">{formatIDR(lineTotals[idx])}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    disabled={lines.length === 1}
                    className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-danger-bg hover:text-danger disabled:invisible"
                    aria-label={`Remove line ${idx + 1}`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {errors.items && <p className="px-5 pb-2 text-xs text-danger">{errors.items}</p>}
        <div className="border-t border-line p-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setLines((ls) => [...ls, { key: newKey(), service_id: "", description: "", quantity: "1", unit_price: "" }])}
            disabled={lines.length >= 100}
          >
            <icons.create width={14} height={14} /> Add line item
          </Button>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Notes & terms" />
          <div className="space-y-4 p-5">
            <Field label="Notes" htmlFor="notes" error={errors.notes} hint="Shown on the invoice.">
              <Textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field label="Terms and conditions" htmlFor="terms" error={errors.terms_and_conditions}>
              <Textarea id="terms" rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} />
            </Field>
          </div>
        </Card>
        <Card className="h-fit lg:col-span-2">
          <CardHeader title="Summary" />
          <dl className="space-y-3 p-5 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Subtotal</dt>
              <dd className="tabular-nums">{formatIDR(subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-ink-soft">
                <label htmlFor="discount">Discount (IDR)</label>
              </dt>
              <dd className="w-40">
                <Input id="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" className="text-right" aria-invalid={!!errors.discount_amount} />
              </dd>
            </div>
            {errors.discount_amount && <p className="text-right text-xs text-danger">{errors.discount_amount}</p>}
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatIDR(total)}</dd>
            </div>
          </dl>
          <div className="flex flex-col gap-2 border-t border-line p-5">
            <Button type="button" onClick={() => submit(true)} loading={pending} disabled={customers.length === 0}>
              Save & issue invoice
            </Button>
            <Button type="submit" variant="secondary" disabled={pending}>
              Save as draft
            </Button>
            <p className="text-xs text-muted">
              Issuing assigns the invoice number and locks the details. Drafts can be edited and don&apos;t count as revenue.
            </p>
          </div>
        </Card>
      </div>
    </form>
  );
}
