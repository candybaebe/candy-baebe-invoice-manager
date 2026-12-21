import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import { InvoiceDocument, type InvoicePdfData } from "./invoice-document";

/** Fetches the logo once with a timeout; a missing/broken logo never breaks the PDF. */
export async function loadLogo(url: string | null | undefined): Promise<InvoicePdfData["logo"]> {
  // https only, except a local Supabase during development.
  if (!url || !(/^https:\/\//.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url))) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 2_500_000) return null;
    if (type.includes("png") || buf.subarray(0, 4).toString("hex") === "89504e47") return { data: buf, format: "png" };
    if (type.includes("jpeg") || type.includes("jpg") || buf.subarray(0, 2).toString("hex") === "ffd8") return { data: buf, format: "jpg" };
    return null;
  } catch {
    return null;
  }
}

export async function renderInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return renderToBuffer(InvoiceDocument({ data }));
}
