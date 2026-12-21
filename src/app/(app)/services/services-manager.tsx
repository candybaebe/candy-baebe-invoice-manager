"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { formatIDR } from "@/lib/format";
import type { Service } from "@/lib/types";
import { fieldErrors, serviceSchema } from "@/lib/validation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { deleteService, saveService, setServiceActive } from "./actions";

type Filter = "all" | "active" | "inactive";

export function ServicesManager({ services, usedIds }: { services: Service[]; usedIds: string[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Service | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const used = useMemo(() => new Set(usedIds), [usedIds]);

  const visible = services.filter((s) => {
    if (filter === "active" && !s.is_active) return false;
    if (filter === "inactive" && s.is_active) return false;
    const needle = q.trim().toLowerCase();
    return !needle || s.service_name.toLowerCase().includes(needle) || (s.description ?? "").toLowerCase().includes(needle);
  });

  function open(service: Service | null) {
    setEditing(service);
    dialog.current?.showModal();
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => open(null)}>Add service</Button>
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services" className="max-w-xs" aria-label="Search services" />
          <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="w-40" aria-label="Filter by status">
            <option value="all">All services</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </Select>
        </div>
        {visible.length === 0 ? (
          <EmptyState title="No services found" description="Adjust the search or add a new service." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Service</Th>
                <Th className="text-right">Default price</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <Tr key={s.id}>
                  <Td>
                    <p className="font-medium">{s.service_name}</p>
                    {s.description && <p className="text-xs text-muted">{s.description}</p>}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {Number(s.default_price) === 0 ? <span className="text-muted">Not set</span> : formatIDR(s.default_price)}
                  </Td>
                  <Td>
                    <Badge tone={s.is_active ? "active" : "inactive"}>{s.is_active ? "Active" : "Inactive"}</Badge>
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => open(s)}>
                        Edit
                      </Button>
                      <ConfirmButton
                        size="sm"
                        variant="ghost"
                        title={s.is_active ? "Deactivate service?" : "Activate service?"}
                        description={
                          s.is_active
                            ? "It won't be offered on new invoices. Existing invoices are not affected."
                            : "It will be available again when creating invoices."
                        }
                        confirmLabel={s.is_active ? "Deactivate" : "Activate"}
                        action={() => setServiceActive(s.id, !s.is_active)}
                      >
                        {s.is_active ? "Deactivate" : "Activate"}
                      </ConfirmButton>
                      {!used.has(s.id) && (
                        <ConfirmButton
                          size="sm"
                          variant="ghost"
                          title="Delete service?"
                          description="This service has never been invoiced, so it can be deleted permanently."
                          confirmLabel="Delete"
                          action={() => deleteService(s.id)}
                        >
                          Delete
                        </ConfirmButton>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <dialog ref={dialog} className="m-auto w-[min(94vw,520px)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl" onClose={() => setEditing(null)}>
        <ServiceForm key={editing?.id ?? "new"} service={editing} onDone={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function ServiceForm({ service, onDone }: { service: Service | null; onDone: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    const input = {
      service_name: String(fd.get("service_name") ?? ""),
      description: String(fd.get("description") ?? ""),
      default_price: String(fd.get("default_price") ?? ""),
      is_active: fd.get("is_active") === "on",
    };
    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    startTransition(async () => {
      const res = await saveService(service?.id ?? null, input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast("success", res.message ?? "Saved");
      onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 p-6" noValidate>
      <h2 className="text-base font-semibold">{service ? "Edit service" : "New service"}</h2>
      {formError && <FormMessage kind="error">{formError}</FormMessage>}
      <Field label="Service name" htmlFor="service_name" required error={errors.service_name}>
        <Input id="service_name" name="service_name" defaultValue={service?.service_name} aria-invalid={!!errors.service_name} />
      </Field>
      <Field label="Description" htmlFor="description" error={errors.description}>
        <Textarea id="description" name="description" rows={2} defaultValue={service?.description ?? ""} />
      </Field>
      <Field
        label="Default price (IDR)"
        htmlFor="default_price"
        required
        error={errors.default_price}
        hint="Used as the starting price on new invoices. You can still change it per invoice."
      >
        <Input
          id="default_price"
          name="default_price"
          inputMode="decimal"
          defaultValue={service ? String(Number(service.default_price)) : ""}
          placeholder="e.g. 1500000"
          aria-invalid={!!errors.default_price}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_active" defaultChecked={service?.is_active ?? true} className="h-4 w-4 accent-blush-600" />
        Active (available on new invoices)
      </label>
      <p className="text-xs text-muted">Changing a price never changes invoices that were already created.</p>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {service ? "Save changes" : "Create service"}
        </Button>
      </div>
    </form>
  );
}
