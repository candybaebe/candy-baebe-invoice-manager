import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email address");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Enter a valid date");

/** Accepts numbers or strings like "1.500.000" / "1500000" / "1500000.50". */
export const money = z.preprocess(
  (v) => {
    if (typeof v === "number") return v;
    if (typeof v !== "string") return v;
    const s = v.trim().replace(/\s/g, "");
    if (s === "") return Number.NaN;
    // Indonesian grouping "1.500.000" or "1.500.000,50"
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
    if (/^\d+(,\d{1,2})$/.test(s)) return Number(s.replace(",", "."));
    return Number(s);
  },
  z
    .number({ message: "Enter a valid amount" })
    .finite("Enter a valid amount")
    .min(0, "Amount cannot be negative")
    .max(9_999_999_999_999, "Amount is too large")
    .refine((n) => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "Use at most 2 decimals"),
);

export const customerSchema = z.object({
  customer_name: z.string().trim().min(1, "Name is required").max(160),
  email: optionalEmail,
  phone: optionalText(40),
  address: optionalText(500),
  notes: optionalText(2000),
});
export type CustomerInput = z.infer<typeof customerSchema>;

export const serviceSchema = z.object({
  service_name: z.string().trim().min(1, "Service name is required").max(120),
  description: optionalText(1000),
  default_price: money,
  is_active: z.boolean(),
});
export type ServiceInput = z.infer<typeof serviceSchema>;

export const invoiceItemSchema = z.object({
  service_id: z.string().uuid().nullable(),
  description: z.string().trim().min(1, "Description is required").max(500),
  quantity: z.preprocess(
    (v) => (typeof v === "string" ? Number(v.replace(",", ".")) : v),
    z
      .number({ message: "Enter a quantity" })
      .finite()
      .gt(0, "Quantity must be more than 0")
      .max(100000, "Quantity is too large")
      .refine((n) => Number.isInteger(Math.round(n * 100)) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use at most 2 decimals"),
  ),
  unit_price: money,
});

export const invoiceSchema = z
  .object({
    invoice_id: z.string().uuid().nullable(),
    customer_id: z.string().uuid({ message: "Select a customer" }),
    invoice_date: isoDate,
    due_date: isoDate,
    discount_amount: money,
    notes: optionalText(4000),
    terms_and_conditions: optionalText(4000),
    items: z.array(invoiceItemSchema).min(1, "Add at least one line item").max(100),
    issue: z.boolean(),
    client_request_id: z.string().uuid(),
  })
  .superRefine((v, ctx) => {
    if (v.due_date < v.invoice_date) {
      ctx.addIssue({ code: "custom", path: ["due_date"], message: "Due date cannot be before the invoice date" });
    }
    const subtotal = v.items.reduce((s, i) => s + Math.round(i.quantity * i.unit_price * 100) / 100, 0);
    if (v.discount_amount > subtotal + 1e-9) {
      ctx.addIssue({ code: "custom", path: ["discount_amount"], message: "Discount cannot exceed the subtotal" });
    }
  });
export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const paymentSchema = z.object({
  invoice_id: z.string().uuid(),
  payment_date: isoDate,
  amount: money.refine((n) => n > 0, "Amount must be more than 0"),
  payment_method: z.enum(["bank_transfer", "e_wallet"], { message: "Choose a payment method" }),
  payment_reference: optionalText(120),
  notes: optionalText(1000),
  allow_overpayment: z.boolean(),
  client_request_id: z.string().uuid(),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const settingsSchema = z.object({
  business_name: z.string().trim().min(1, "Business name is required").max(120),
  business_email: optionalEmail,
  business_phone: optionalText(40),
  business_address: optionalText(500),
  logo_url: z
    .string()
    .trim()
    .max(1000)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .refine((v) => v === null || /^https:\/\//.test(v) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(v), "Logo must be an https URL"),
  bank_name: optionalText(120),
  bank_account_name: optionalText(120),
  bank_account_number: optionalText(60),
  ewallet_provider: optionalText(60),
  ewallet_number: optionalText(60),
  default_payment_terms_days: z.coerce.number().int("Use whole days").min(0).max(365),
  default_terms_and_conditions: optionalText(4000),
  invoice_footer: optionalText(500),
  default_currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code"),
  invoice_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, "Use 1-10 letters or digits"),
  invoice_number_padding: z.coerce.number().int().min(3).max(8),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

export const dateRangeSchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, { message: "Start date must be before end date", path: ["to"] });

/** Flattens zod issues into { field: message } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
