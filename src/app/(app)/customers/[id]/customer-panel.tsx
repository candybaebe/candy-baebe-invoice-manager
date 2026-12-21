"use client";
import { useState } from "react";
import type { Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { CustomerForm } from "../customer-form";
import { deleteCustomer, setCustomerArchived } from "../actions";

export function CustomerPanel({ customer, invoiceCount }: { customer: Customer; invoiceCount: number }) {
  const [editing, setEditing] = useState(false);
  const archived = Boolean(customer.archived_at);

  return (
    <Card>
      <CardHeader
        title="Details"
        action={
          !editing && (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )
        }
      />
      <div className="p-5">
        {editing ? (
          <CustomerForm customer={customer} onDone={() => setEditing(false)} />
        ) : (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Item label="Email" value={customer.email} />
            <Item label="Phone" value={customer.phone} />
            <Item label="Address" value={customer.address} wide />
            <Item label="Notes" value={customer.notes} wide />
          </dl>
        )}
      </div>
      {!editing && (
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
          {archived ? (
            <ConfirmButton
              variant="secondary"
              title="Restore customer?"
              description="The customer will appear in customer lists and can be invoiced again."
              confirmLabel="Restore"
              action={() => setCustomerArchived(customer.id, false)}
            >
              Restore
            </ConfirmButton>
          ) : (
            <ConfirmButton
              variant="secondary"
              title="Archive customer?"
              description="Archived customers are hidden from lists and can't receive new invoices. Their invoices and payments are kept."
              confirmLabel="Archive"
              action={() => setCustomerArchived(customer.id, true)}
            >
              Archive
            </ConfirmButton>
          )}
          {invoiceCount === 0 ? (
            <ConfirmButton
              title="Delete customer permanently?"
              description="This customer has no invoices, so they can be deleted. This cannot be undone."
              confirmLabel="Delete"
              action={() => deleteCustomer(customer.id)}
              redirectTo="/customers"
            >
              Delete
            </ConfirmButton>
          ) : (
            <p className="self-center text-xs text-muted">Customers with invoices can be archived but not deleted.</p>
          )}
        </div>
      )}
    </Card>
  );
}

function Item({ label, value, wide }: { label: string; value: string | null; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 whitespace-pre-line text-ink">{value || "—"}</dd>
    </div>
  );
}
