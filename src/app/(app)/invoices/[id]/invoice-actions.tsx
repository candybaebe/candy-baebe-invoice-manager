"use client";
import { useRef, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { PaymentForm } from "../../payments/payment-form";
import { deleteDraftInvoice, issueInvoice } from "../actions";
import Link from "next/link";

export function DraftActions({ id }: { id: string }) {
  return (
    <>
      <ConfirmButton
        variant="ghost"
        size="md"
        title="Delete this draft?"
        description="The draft and its line items will be removed. This cannot be undone."
        confirmLabel="Delete draft"
        action={() => deleteDraftInvoice(id)}
        redirectTo="/invoices"
      >
        Delete
      </ConfirmButton>
      <Link href={`/invoices/${id}/edit`} className={buttonClass("secondary")}>
        Edit draft
      </Link>
      <ConfirmButton
        variant="primary"
        size="md"
        title="Issue this invoice?"
        description="An invoice number will be assigned and the customer, items and amounts will be locked. Issued invoices can't be edited or deleted."
        confirmLabel="Issue invoice"
        action={() => issueInvoice(id)}
      >
        Issue invoice
      </ConfirmButton>
    </>
  );
}

export function PdfActions({ id }: { id: string }) {
  const [printing, setPrinting] = useState(false);
  const pdfUrl = `/api/invoices/${id}/pdf`;

  function print() {
    setPrinting(true);
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    frame.src = pdfUrl;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(pdfUrl, "_blank", "noopener");
      } finally {
        setPrinting(false);
        setTimeout(() => frame.remove(), 60_000);
      }
    };
    document.body.appendChild(frame);
  }

  return (
    <>
      <a href={pdfUrl} target="_blank" rel="noopener" className={buttonClass("secondary")}>
        Preview PDF
      </a>
      <a href={`${pdfUrl}?download=1`} className={buttonClass("secondary")}>
        Download PDF
      </a>
      <Button variant="secondary" onClick={print} loading={printing}>
        Print
      </Button>
    </>
  );
}

export function RecordPaymentButton({
  invoiceId,
  balanceDue,
  today,
  requestId,
}: {
  invoiceId: string;
  balanceDue: number;
  today: string;
  requestId: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="accent"
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        Record payment
      </Button>
      <dialog ref={ref} onClose={() => setOpen(false)} className="m-auto w-[min(94vw,560px)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl">
        <div className="p-6">
          <h2 className="mb-4 text-base font-semibold">Record payment</h2>
          {open && (
            <PaymentForm invoiceId={invoiceId} balanceDue={balanceDue} today={today} requestId={requestId} onDone={() => ref.current?.close()} />
          )}
        </div>
      </dialog>
    </>
  );
}
