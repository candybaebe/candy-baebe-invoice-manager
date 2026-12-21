import type { NextRequest } from "next/server";
import { getAuthorisedClient } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { buildReportTable, REPORTS, type ReportKey } from "@/lib/reports";
import { dateRangeSchema } from "@/lib/validation";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/reports/[report]">) {
  const { report } = await ctx.params;
  if (!(report in REPORTS)) return new Response("Unknown report", { status: 404 });

  const auth = await getAuthorisedClient();
  if (!auth) return new Response("Not signed in", { status: 401 });

  const range = dateRangeSchema.safeParse({
    from: request.nextUrl.searchParams.get("from"),
    to: request.nextUrl.searchParams.get("to"),
  });
  if (!range.success) return new Response("Invalid date range", { status: 400 });

  try {
    const table = await buildReportTable(auth.supabase, report as ReportKey, range.data.from, range.data.to);
    // BOM so Excel opens UTF-8 correctly.
    const csv = "\uFEFF" + toCsv(table.headers, table.rows);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="Candy_baebe_${report}_${range.data.from}_to_${range.data.to}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Report failed", { status: 500 });
  }
}
