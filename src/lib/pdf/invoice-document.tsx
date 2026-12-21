import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDate, formatIDR, formatNumber, METHOD_LABEL, STATUS_LABEL } from "@/lib/format";
import type { BusinessSnapshot, CustomerSnapshot, InvoiceStatus, PaymentMethod } from "@/lib/types";

export interface InvoicePdfData {
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  status: InvoiceStatus;
  currency: string;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  notes: string | null;
  terms_and_conditions: string | null;
  customer: CustomerSnapshot;
  business: BusinessSnapshot;
  items: Array<{ description: string; service_name: string | null; quantity: number; unit_price: number; line_total: number }>;
  payments: Array<{ payment_date: string; amount: number; payment_method: PaymentMethod; payment_reference: string | null }>;
  logo: { data: Buffer; format: "png" | "jpg" } | null;
}

const C = {
  ink: "#2b2b2e",
  soft: "#55555b",
  muted: "#8a8a90",
  line: "#ebe8e4",
  blush: "#c2607e",
  blushBg: "#fdf3f5",
};

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 64, paddingHorizontal: 44, fontFamily: "Helvetica", fontSize: 9.5, color: C.ink, backgroundColor: "#ffffff", lineHeight: 1.4 },
  accentBar: { position: "absolute", top: 0, left: 0, right: 0, height: 5, backgroundColor: C.blush },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandRow: { flexDirection: "row", alignItems: "center" },
  logo: { width: 44, height: 44, objectFit: "contain", marginRight: 10 },
  logoFallback: { width: 36, height: 36, borderRadius: 9, backgroundColor: C.blushBg, marginRight: 10, justifyContent: "center", alignItems: "center" },
  logoFallbackText: { color: C.blush, fontFamily: "Helvetica-Bold", fontSize: 14 },
  businessName: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  small: { fontSize: 8.5, color: C.soft },
  title: { fontSize: 22, fontFamily: "Helvetica-Bold", letterSpacing: 1, textAlign: "right", lineHeight: 1 },
  number: { fontSize: 10, color: C.blush, textAlign: "right", marginTop: 6, fontFamily: "Helvetica-Bold" },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 28, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: C.line },
  label: { fontSize: 7.5, color: C.muted, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3 },
  metaGrid: { flexDirection: "row" },
  metaCell: { marginLeft: 24, minWidth: 70 },
  strong: { fontFamily: "Helvetica-Bold" },
  table: { marginTop: 18 },
  thRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.ink, paddingBottom: 6 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 8 },
  th: { fontSize: 7.5, color: C.soft, textTransform: "uppercase", letterSpacing: 0.6 },
  cDesc: { flex: 1, paddingRight: 8 },
  cQty: { width: 40, textAlign: "right" },
  cPrice: { width: 95, textAlign: "right" },
  cAmt: { width: 100, textAlign: "right" },
  totalsWrap: { flexDirection: "row", justifyContent: "flex-end", marginTop: 14 },
  totals: { width: 235 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grandRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, marginTop: 4, borderTopWidth: 1, borderTopColor: C.ink },
  balanceBox: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: C.blushBg, borderRadius: 4 },
  section: { marginTop: 22 },
  twoCol: { flexDirection: "row", marginTop: 22 },
  col: { flex: 1, paddingRight: 16 },
  paidStamp: { position: "absolute", top: 52, right: 175, borderWidth: 1.5, borderColor: C.blush, color: C.blush, paddingVertical: 3, paddingHorizontal: 10, fontFamily: "Helvetica-Bold", fontSize: 11, letterSpacing: 2, transform: "rotate(-8deg)" },
  footer: { position: "absolute", bottom: 28, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, fontSize: 8, color: C.muted },
});

const money = (n: number, currency: string) => formatIDR(n, currency);

export function InvoiceDocument({ data }: { data: InvoicePdfData }) {
  const b = data.business;
  const c = data.customer;
  const cur = data.currency;
  const overpaid = data.balance_due < 0;
  const hasBank = Boolean(b.bank_name || b.bank_account_number);
  const hasWallet = Boolean(b.ewallet_provider || b.ewallet_number);

  return (
    <Document title={`${b.business_name} ${data.invoice_number}`} author={b.business_name} subject={`Invoice ${data.invoice_number}`} creator="Candy_baebe Invoice Manager">
      <Page size="A4" orientation="portrait" style={s.page}>
        <View style={s.accentBar} fixed />

        <View style={s.header}>
          <View style={{ maxWidth: 280 }}>
            <View style={s.brandRow}>
              {data.logo ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
                <Image style={s.logo} src={{ data: data.logo.data, format: data.logo.format }} />
              ) : (
                <View style={s.logoFallback}>
                  <Text style={s.logoFallbackText}>{(b.business_name || "C").slice(0, 1).toUpperCase()}</Text>
                </View>
              )}
              <Text style={s.businessName}>{b.business_name}</Text>
            </View>
            <View style={{ marginTop: 8 }}>
              {b.business_address ? <Text style={s.small}>{b.business_address}</Text> : null}
              {b.business_email ? <Text style={s.small}>{b.business_email}</Text> : null}
              {b.business_phone ? <Text style={s.small}>{b.business_phone}</Text> : null}
            </View>
          </View>
          <View>
            <Text style={s.title}>INVOICE</Text>
            <Text style={s.number}>{data.invoice_number}</Text>
          </View>
        </View>

        {data.status === "paid" && <Text style={s.paidStamp}>PAID</Text>}

        <View style={s.metaRow}>
          <View style={{ maxWidth: 240 }}>
            <Text style={s.label}>Billed to</Text>
            <Text style={s.strong}>{c.customer_name}</Text>
            {c.email ? <Text style={s.small}>{c.email}</Text> : null}
            {c.phone ? <Text style={s.small}>{c.phone}</Text> : null}
            {c.address ? <Text style={s.small}>{c.address}</Text> : null}
          </View>
          <View style={s.metaGrid}>
            <View style={s.metaCell}>
              <Text style={s.label}>Invoice date</Text>
              <Text>{formatDate(data.invoice_date)}</Text>
            </View>
            <View style={s.metaCell}>
              <Text style={s.label}>Due date</Text>
              <Text>{formatDate(data.due_date)}</Text>
            </View>
            <View style={s.metaCell}>
              <Text style={s.label}>Status</Text>
              <Text>{STATUS_LABEL[data.status]}</Text>
            </View>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.thRow} fixed>
            <Text style={[s.th, s.cDesc]}>Description</Text>
            <Text style={[s.th, s.cQty]}>Qty</Text>
            <Text style={[s.th, s.cPrice]}>Unit price</Text>
            <Text style={[s.th, s.cAmt]}>Amount</Text>
          </View>
          {data.items.map((it, i) => (
            <View key={i} style={s.tr} wrap={false}>
              <View style={s.cDesc}>
                <Text>{it.description}</Text>
                {it.service_name && it.service_name !== it.description ? <Text style={[s.small, { color: C.muted }]}>{it.service_name}</Text> : null}
              </View>
              <Text style={s.cQty}>{formatNumber(it.quantity)}</Text>
              <Text style={s.cPrice}>{money(it.unit_price, cur)}</Text>
              <Text style={s.cAmt}>{money(it.line_total, cur)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totalsWrap} wrap={false}>
          <View style={s.totals}>
            <View style={s.totalRow}>
              <Text style={{ color: C.soft }}>Subtotal</Text>
              <Text>{money(data.subtotal, cur)}</Text>
            </View>
            {data.discount_amount > 0 ? (
              <View style={s.totalRow}>
                <Text style={{ color: C.soft }}>Discount</Text>
                <Text>- {money(data.discount_amount, cur)}</Text>
              </View>
            ) : null}
            <View style={s.grandRow}>
              <Text style={s.strong}>Total</Text>
              <Text style={s.strong}>{money(data.total_amount, cur)}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={{ color: C.soft }}>Amount paid</Text>
              <Text>{money(data.amount_paid, cur)}</Text>
            </View>
            <View style={s.balanceBox}>
              <Text style={s.strong}>{overpaid ? "Overpaid (excess)" : "Balance due"}</Text>
              <Text style={[s.strong, { color: C.blush }]}>{money(Math.abs(data.balance_due), cur)}</Text>
            </View>
          </View>
        </View>

        {data.payments.length > 0 && (
          <View style={s.section} wrap={false}>
            <Text style={s.label}>Payments received</Text>
            {data.payments.map((p, i) => (
              <View key={i} style={[s.totalRow, { borderBottomWidth: 1, borderBottomColor: C.line }]}>
                <Text style={{ color: C.soft }}>
                  {formatDate(p.payment_date)} · {METHOD_LABEL[p.payment_method]}
                  {p.payment_reference ? ` · ${p.payment_reference}` : ""}
                </Text>
                <Text>{money(p.amount, cur)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={s.twoCol} wrap={false}>
          <View style={s.col}>
            <Text style={s.label}>Payment information</Text>
            {hasBank ? (
              <View style={{ marginBottom: 6 }}>
                <Text style={s.strong}>Bank transfer</Text>
                {b.bank_name ? <Text style={s.small}>{b.bank_name}</Text> : null}
                {b.bank_account_number ? <Text style={s.small}>Account no. {b.bank_account_number}</Text> : null}
                {b.bank_account_name ? <Text style={s.small}>Account name {b.bank_account_name}</Text> : null}
              </View>
            ) : null}
            {hasWallet ? (
              <View>
                <Text style={s.strong}>E-wallet</Text>
                <Text style={s.small}>
                  {b.ewallet_provider ?? ""} {b.ewallet_number ?? ""}
                </Text>
              </View>
            ) : null}
            {!hasBank && !hasWallet ? <Text style={s.small}>Please contact us for payment details.</Text> : null}
            <Text style={[s.small, { marginTop: 6 }]}>Please include {data.invoice_number} as your payment reference.</Text>
          </View>
          <View style={s.col}>
            {data.notes ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={s.label}>Notes</Text>
                <Text style={s.small}>{data.notes}</Text>
              </View>
            ) : null}
            {data.terms_and_conditions ? (
              <View>
                <Text style={s.label}>Terms & conditions</Text>
                <Text style={s.small}>{data.terms_and_conditions}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text>{b.invoice_footer || `Thank you for choosing ${b.business_name}.`}</Text>
          <Text>{data.invoice_number}</Text>
        </View>
      </Page>
    </Document>
  );
}

export function pdfFilename(businessName: string, invoiceNumber: string) {
  const safe = (v: string) => v.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return `${safe(businessName) || "Candy_baebe"}_${safe(invoiceNumber)}.pdf`;
}
