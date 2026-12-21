import { describe, expect, it } from "vitest";
import { addDays, formatDate, formatIDR, todayJakarta } from "@/lib/format";
import { invoiceSchema, money, paymentSchema } from "@/lib/validation";
import { pdfFilename } from "@/lib/pdf/invoice-document";

describe("formatting", () => {
  it("formats Rupiah with Indonesian grouping", () => {
    expect(formatIDR(1500000)).toBe("Rp 1.500.000");
    expect(formatIDR(0)).toBe("Rp 0");
    expect(formatIDR(1234.5)).toBe("Rp 1.234,5");
  });
  it("formats date-only strings without timezone drift", () => {
    expect(formatDate("2027-01-05")).toBe("5 Jan 2027");
  });
  it("computes Jakarta today and adds days", () => {
    expect(todayJakarta(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01");
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
  });
  it("builds the predictable PDF filename", () => {
    expect(pdfFilename("Candy_baebe", "INV-2027-0001")).toBe("Candy_baebe_INV-2027-0001.pdf");
  });
});

describe("validation", () => {
  it("parses Indonesian and plain amounts", () => {
    expect(money.parse("1.500.000")).toBe(1500000);
    expect(money.parse("1500000")).toBe(1500000);
    expect(money.parse("1.500.000,50")).toBe(1500000.5);
    expect(money.safeParse("-5").success).toBe(false);
    expect(money.safeParse("abc").success).toBe(false);
    expect(money.safeParse("1.234").success).toBe(true);
  });

  const base = {
    invoice_id: null,
    customer_id: "11111111-1111-4111-8111-111111111111",
    invoice_date: "2027-01-02",
    due_date: "2027-01-09",
    discount_amount: "0",
    notes: "",
    terms_and_conditions: "",
    items: [{ service_id: null, description: "Visa", quantity: "2", unit_price: "1500000" }],
    issue: true,
    client_request_id: "22222222-2222-4222-8222-222222222222",
  };
  it("accepts a valid invoice", () => {
    expect(invoiceSchema.safeParse(base).success).toBe(true);
  });
  it("rejects discount above subtotal, bad dates, empty items, zero qty", () => {
    expect(invoiceSchema.safeParse({ ...base, discount_amount: "3000001" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, due_date: "2027-01-01" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, items: [{ ...base.items[0], quantity: "0" }] }).success).toBe(false);
  });
  it("requires a positive payment amount and a supported method", () => {
    const p = {
      invoice_id: base.customer_id,
      payment_date: "2027-01-03",
      amount: "500000",
      payment_method: "bank_transfer",
      payment_reference: "",
      notes: "",
      allow_overpayment: false,
      client_request_id: base.client_request_id,
    };
    expect(paymentSchema.safeParse(p).success).toBe(true);
    expect(paymentSchema.safeParse({ ...p, amount: "0" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...p, payment_method: "cash" }).success).toBe(false);
  });
});
