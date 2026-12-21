"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/types";
import { Button } from "./button";
import { useToast } from "./toast";

/**
 * A button that asks for confirmation in a modal before running a server action.
 * Used for every destructive action in the app.
 */
export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel = "Confirm",
  variant = "danger",
  size = "sm",
  action,
  successMessage,
  redirectTo,
}: {
  children: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  variant?: "danger" | "secondary" | "primary" | "ghost";
  size?: "sm" | "md";
  action: () => Promise<ActionResult<unknown>>;
  successMessage?: string;
  redirectTo?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  function run() {
    setError(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        ref.current?.close();
        toast("success", res.message ?? successMessage ?? "Done");
        if (redirectTo) router.push(redirectTo);
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => ref.current?.showModal()}>
        {children}
      </Button>
      <dialog
        ref={ref}
        className="m-auto w-[min(92vw,420px)] rounded-2xl border border-white bg-white p-0 text-ink shadow-2xl"
        onClose={() => setError(null)}
      >
        <div className="p-6">
          <h2 className="font-serif text-2xl italic">{title}</h2>
          <div className="mt-2 text-sm text-ink-soft">{description}</div>
          {error && <p className="mt-3 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => ref.current?.close()} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant={variant === "danger" ? "primary" : "primary"} className={variant === "danger" ? "bg-danger hover:bg-danger/90" : ""} onClick={run} loading={pending}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
