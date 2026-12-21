export type InvoiceStatus = "draft" | "unpaid" | "partial" | "paid" | "overdue";
export type PaymentMethod = "bank_transfer" | "e_wallet";

export interface Profile {
  id: string;
  business_name: string;
  business_email: string | null;
  business_phone: string | null;
  business_address: string | null;
  logo_url: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  ewallet_provider: string | null;
  ewallet_number: string | null;
  default_payment_terms_days: number;
  default_terms_and_conditions: string | null;
  invoice_footer: string | null;
  default_currency: string;
  invoice_prefix: string;
  invoice_number_padding: number;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  customer_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  service_name: string;
  description: string | null;
  default_price: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InvoiceOverview {
  id: string;
  invoice_number: string | null;
  customer_id: string;
  customer_name: string;
  invoice_date: string;
  due_date: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  status: InvoiceStatus;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerSnapshot {
  id: string;
  customer_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
}

export interface BusinessSnapshot {
  business_name: string;
  business_email: string | null;
  business_phone: string | null;
  business_address: string | null;
  logo_url: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  ewallet_provider: string | null;
  ewallet_number: string | null;
  invoice_footer: string | null;
}

export interface Invoice {
  id: string;
  invoice_number: string | null;
  customer_id: string;
  invoice_date: string;
  due_date: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  status: InvoiceStatus;
  notes: string | null;
  terms_and_conditions: string | null;
  issued_at: string | null;
  customer_snapshot: CustomerSnapshot | null;
  business_snapshot: BusinessSnapshot | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  service_id: string | null;
  service_name: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  position: number;
}

export interface Payment {
  id: string;
  invoice_id: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  payment_reference: string | null;
  notes: string | null;
  created_at: string;
}

/** Result shape returned by every server action. */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; code?: string };
