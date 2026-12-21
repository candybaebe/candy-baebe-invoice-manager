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
  ink: "#1d1a1c",
  soft: "#4f474b",
  muted: "#8a8087",
  line: "#f0e3e8",
  maroon: "#7b2d42",
  rose: "#a8435f",
  pink: "#fbe4eb",
  pinkSoft: "#fdf4f7",
  sky: "#dcebf8",
  butter: "#ffe45c",
};

/** Header band: 14 strips blending sky blue into blush pink (react-pdf has no CSS gradients). */
const BAND = Array.from({ length: 14 }, (_, i) => {
  const t = i / 13;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  const [r1, g1, b1] = [0xdc, 0xeb, 0xf8];
  const [r2, g2, b2] = [0xfb, 0xe4, 0xeb];
  return `rgb(${mix(r1, r2)}, ${mix(g1, g2)}, ${mix(b1, b2)})`;
});

const s = StyleSheet.create({
  page: { paddingTop: 34, paddingBottom: 64, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 9.5, color: C.ink, backgroundColor: "#ffffff", lineHeight: 1.4 },
  // Dreamy header band: sky fading into pink, with soft white "clouds".
  cloud: { position: "absolute", backgroundColor: "#ffffff", opacity: 0.7, borderRadius: 40 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", height: 92 },
  brandRow: { flexDirection: "row", alignItems: "center" },
  logoFrame: { backgroundColor: "#ffffff", padding: 4, paddingBottom: 9, marginRight: 10, transform: "rotate(-4deg)" },
  logo: { width: 40, height: 40, objectFit: "contain" },
  logoFallback: { width: 34, height: 34, backgroundColor: C.pink, justifyContent: "center", alignItems: "center" },
  logoFallbackText: { color: C.maroon, fontFamily: "Times-Italic", fontSize: 20 },
  businessName: { fontSize: 15, fontFamily: "Helvetica-Bold" },
  small: { fontSize: 8.5, color: C.soft },
  title: { fontSize: 30, fontFamily: "Helvetica-Bold", letterSpacing: -0.5, textAlign: "right", lineHeight: 1 },
  number: { fontSize: 13, fontFamily: "Times-Italic", color: C.ink, backgroundColor: C.butter, paddingHorizontal: 6, paddingVertical: 2, marginTop: 6, alignSelf: "flex-end" },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 20, padding: 14, backgroundColor: "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: C.line },
  label: { fontSize: 7.5, color: C.rose, textTransform: "uppercase", letterSpacing: 0.9, marginBottom: 3, fontFamily: "Helvetica-Bold" },
  metaGrid: { flexDirection: "row" },
  metaCell: { marginLeft: 22, minWidth: 66 },
  strong: { fontFamily: "Helvetica-Bold" },
  table: { marginTop: 18 },
  thRow: { flexDirection: "row", backgroundColor: C.maroon, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 },
  tr: { flexDirection: "row", paddingVertical: 9, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  trAlt: { backgroundColor: C.pinkSoft },
  th: { fontSize: 7.5, color: "#ffffff", textTransform: "uppercase", letterSpacing: 0.8, fontFamily: "Helvetica-Bold" },
  itemTitle: { fontFamily: "Times-Bold", fontSize: 11, color: C.maroon },
  cDesc: { flex: 1, paddingRight: 8 },
  cQty: { width: 40, textAlign: "right" },
  cPrice: { width: 95, textAlign: "right" },
  cAmt: { width: 100, textAlign: "right" },
  totalsWrap: { flexDirection: "row", justifyContent: "flex-end", marginTop: 14 },
  totals: { width: 245 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, paddingHorizontal: 4 },
  grandRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, paddingHorizontal: 4, marginTop: 4, borderTopWidth: 1.5, borderTopColor: C.ink },
  balanceBox: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: C.maroon, borderRadius: 18 },
  balanceText: { color: "#ffffff", fontFamily: "Helvetica-Bold" },
  balanceAmount: { color: "#ffffff", fontFamily: "Times-Bold", fontSize: 14 },
  section: { marginTop: 22 },
  twoCol: { flexDirection: "row", marginTop: 22, padding: 14, backgroundColor: C.pinkSoft, borderRadius: 10 },
  col: { flex: 1, paddingRight: 16 },
  paidStamp: { position: "absolute", top: 40, right: 190, borderWidth: 2, borderColor: C.maroon, color: C.maroon, backgroundColor: "#ffffff", paddingVertical: 3, paddingHorizontal: 12, fontFamily: "Helvetica-Bold", fontSize: 12, letterSpacing: 2, borderRadius: 4, transform: "rotate(-8deg)" },
  footer: { position: "absolute", bottom: 26, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, fontSize: 8, color: C.muted },
  footerNote: { fontFamily: "Times-Italic", fontSize: 10, color: C.maroon },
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
        {BAND.map((color, i) => (
          <View key={i} style={{ position: "absolute", left: 0, right: 0, top: i * 10, height: 10.5, backgroundColor: color }} />
        ))}
        <View style={[s.cloud, { top: 18, left: 210, width: 120, height: 34 }]} />
        <View style={[s.cloud, { top: 50, left: 300, width: 90, height: 26 }]} />
        <View style={[s.cloud, { top: 84, left: 40, width: 140, height: 30, opacity: 0.55 }]} />

        <View style={s.header}>
          <View style={{ maxWidth: 280 }}>
            <View style={s.brandRow}>
              <View style={s.logoFrame}>
                {data.logo ? (
                  // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
                  <Image style={s.logo} src={{ data: data.logo.data, format: data.logo.format }} />
                ) : (
                  <View style={s.logoFallback}>
                    <Text style={s.logoFallbackText}>{(b.business_name || "c").slice(0, 1).toLowerCase()}</Text>
                  </View>
                )}
              </View>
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
            <View key={i} style={i % 2 === 1 ? [s.tr, s.trAlt] : s.tr} wrap={false}>
              <View style={s.cDesc}>
                <Text style={s.itemTitle}>{it.description}</Text>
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
              <Text style={s.balanceText}>{overpaid ? "Overpaid (excess)" : "Balance due"}</Text>
              <Text style={s.balanceAmount}>{money(Math.abs(data.balance_due), cur)}</Text>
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
          <Text style={s.footerNote}>{b.invoice_footer || `Thank you for choosing ${b.business_name}.`}</Text>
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
