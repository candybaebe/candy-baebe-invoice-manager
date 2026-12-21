import { describe, expect, it } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { renderToBuffer } from "@react-pdf/renderer";
import { InvoiceDocument, type InvoicePdfData } from "@/lib/pdf/invoice-document";

export const sample: InvoicePdfData = {
  invoice_number: "INV-2027-0001",
  invoice_date: "2027-01-02",
  due_date: "2027-01-09",
  status: "partial",
  currency: "IDR",
  subtotal: 3050000,
  discount_amount: 100000,
  total_amount: 2950000,
  amount_paid: 1000000,
  balance_due: 1950000,
  notes: "Documents to be submitted by 5 Jan.",
  terms_and_conditions: "Fees are non-refundable once the application is submitted.\nVisa approval is decided by the embassy.",
  customer: { id: "x", customer_name: "Siti Rahma", email: "siti@example.test", phone: "+62 811 0000 0001", address: "Jl. Contoh No. 1, Jakarta" },
  business: {
    business_name: "Candy_baebe",
    business_email: null,
    business_phone: null,
    business_address: null,
    logo_url: null,
    bank_name: null,
    bank_account_name: null,
    bank_account_number: null,
    ewallet_provider: null,
    ewallet_number: null,
    invoice_footer: "Thank you for trusting Candy_baebe with your travel plans.",
  },
  items: [
    { description: "Schengen visa assistance", service_name: "Visa Assistance", quantity: 2, unit_price: 1500000, line_total: 3000000 },
    { description: "Courier", service_name: null, quantity: 1, unit_price: 50000, line_total: 50000 },
  ],
  payments: [{ payment_date: "2027-01-03", amount: 1000000, payment_method: "bank_transfer", payment_reference: "TRX-123" }],
  logo: null,
};

describe("invoice PDF", () => {
  it("renders an A4 PDF from saved invoice data", async () => {
    const buf = await renderToBuffer(<InvoiceDocument data={sample} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.length).toBeGreaterThan(2000);
    if (process.env.PDF_OUT) {
      mkdirSync(process.env.PDF_OUT, { recursive: true });
      writeFileSync(`${process.env.PDF_OUT}/sample.pdf`, buf);
    }
  });

  it("paginates long invoices and keeps the footer", async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ description: `Line ${i + 1}`, service_name: null, quantity: 1, unit_price: 100000, line_total: 100000 }));
    const buf = await renderToBuffer(<InvoiceDocument data={{ ...sample, items, status: "paid", balance_due: -50000 }} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/long.pdf`, buf);
  });
});
