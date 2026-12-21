import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatIDR } from "@/lib/format";
import { firstParam, sanitizeSearch } from "@/lib/search";
import type { Customer } from "@/lib/types";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage(props: PageProps<"/customers">) {
  return (
    <>
      <PageHeader
        title="Your"
        accent="customers"
        description="Everyone you've invoiced or are about to."
        actions={<LinkButton href="/customers/new">Add customer</LinkButton>}
      />
      <Suspense fallback={<PageSkeleton />}>
        <CustomersContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function CustomersContent({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  const sp = await searchParams;
  const q = sanitizeSearch(firstParam(sp.q));
  const showArchived = firstParam(sp.archived) === "1";
  const { supabase } = await requireUser();

  let query = supabase.from("customers").select("*").order("customer_name").limit(200);
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (q) query = query.or(`customer_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const customers = (data ?? []) as Customer[];

  const totals = new Map<string, { count: number; outstanding: number }>();
  if (customers.length) {
    const { data: inv } = await supabase
      .from("invoices")
      .select("customer_id, balance_due")
      .neq("status", "draft")
      .in("customer_id", customers.map((c) => c.id));
    for (const row of inv ?? []) {
      const t = totals.get(row.customer_id) ?? { count: 0, outstanding: 0 };
      t.count += 1;
      t.outstanding += Math.max(0, Number(row.balance_due));
      totals.set(row.customer_id, t);
    }
  }

  return (
    <Card>
      <form className="flex flex-wrap items-center gap-2 border-b border-line p-4" role="search">
        <Input name="q" defaultValue={q} placeholder="Search name, email or phone" className="max-w-xs" aria-label="Search customers" />
        {showArchived && <input type="hidden" name="archived" value="1" />}
        <button className={buttonClass("secondary")} type="submit">
          Search
        </button>
        <div className="ml-auto flex gap-1 text-sm">
          <Link href="/customers" className={buttonClass(showArchived ? "ghost" : "secondary", "sm")}>Active</Link>
          <Link href="/customers?archived=1" className={buttonClass(showArchived ? "secondary" : "ghost", "sm")}>Archived</Link>
        </div>
      </form>
      {customers.length === 0 ? (
        <EmptyState
          title={q ? "No customers match your search" : showArchived ? "No archived customers" : "No customers yet"}
          description={q ? "Try a different name, email or phone number." : "Add your first customer to start invoicing."}
          action={!q && !showArchived ? <LinkButton href="/customers/new" size="sm">Add customer</LinkButton> : undefined}
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Contact</Th>
              <Th className="text-right">Invoices</Th>
              <Th className="text-right">Outstanding</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const t = totals.get(c.id);
              return (
                <Tr key={c.id}>
                  <Td>
                    <Link href={`/customers/${c.id}`} className="font-medium hover:text-blush-700">
                      {c.customer_name}
                    </Link>
                    {c.archived_at && <span className="ml-2"><Badge tone="archived">Archived</Badge></span>}
                  </Td>
                  <Td className="text-ink-soft">
                    <div>{c.email ?? "—"}</div>
                    <div className="text-xs text-muted">{c.phone}</div>
                  </Td>
                  <Td className="text-right tabular-nums">{t?.count ?? 0}</Td>
                  <Td className="text-right tabular-nums">{t && t.outstanding > 0 ? formatIDR(t.outstanding) : "—"}</Td>
                  <Td className="text-right">
                    <Link href={`/customers/${c.id}`} className="text-xs font-medium text-blush-700 hover:underline">
                      View
                    </Link>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
