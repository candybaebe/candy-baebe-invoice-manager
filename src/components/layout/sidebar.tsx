"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { icons } from "./icons";
import { Logo } from "./logo";

const NAV = [
  { href: "/", label: "Dashboard", icon: icons.dashboard },
  { href: "/customers", label: "Customers", icon: icons.customers },
  { href: "/invoices", label: "Invoices", icon: icons.invoices },
  { href: "/invoices/new", label: "Create Invoice", icon: icons.create },
  { href: "/services", label: "Services & Pricing", icon: icons.services },
  { href: "/payments", label: "Payments", icon: icons.payments },
  { href: "/reports", label: "Reports", icon: icons.reports },
  { href: "/settings", label: "Settings", icon: icons.settings },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/invoices") return pathname === "/invoices" || (pathname.startsWith("/invoices/") && !pathname.startsWith("/invoices/new"));
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  // The pathname is request data, so the active state streams in; the links render immediately.
  return (
    <Suspense fallback={<NavLinks pathname={null} onNavigate={onNavigate} />}>
      <ActiveNav onNavigate={onNavigate} />
    </Suspense>
  );
}

function ActiveNav({ onNavigate }: { onNavigate?: () => void }) {
  return <NavLinks pathname={usePathname()} onNavigate={onNavigate} />;
}

function NavLinks({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-2" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname !== null && isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-full border px-3.5 py-2 text-sm transition-all",
              active
                ? "border-maroon bg-maroon font-medium text-white shadow-[0_6px_16px_-6px_rgb(123,45,66,0.6)]"
                : "border-ink/15 bg-white/50 text-ink underline-offset-4 hover:border-ink/70 hover:bg-white/90 hover:underline",
            )}
          >
            <Icon className={active ? "text-blush-200" : "text-ink-soft"} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ footer, children }: { footer: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen flex-col border-r border-white/70 bg-white/45 px-4 py-6 backdrop-blur-xl lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <div className="mt-8 flex-1 overflow-y-auto">
          <NavList />
        </div>
        <div className="border-t border-ink/10 pt-4">{footer}</div>
      </aside>

      {/* Mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-white/70 bg-white/60 px-4 py-3 backdrop-blur-xl lg:hidden">
        <Logo />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full border border-ink/20 bg-white/70 p-2 text-ink hover:bg-white"
          aria-label="Open menu"
        >
          <icons.menu />
        </button>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/20" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-[#eef4fb]/95 px-4 py-5 shadow-xl backdrop-blur-xl">
            <div className="flex items-center justify-between px-2">
              <Logo />
              <button type="button" className="rounded-lg p-2 text-ink-soft hover:bg-surface" onClick={() => setOpen(false)} aria-label="Close menu">
                <icons.close />
              </button>
            </div>
            <div className="mt-6 flex-1 overflow-y-auto">
              <NavList onNavigate={() => setOpen(false)} />
            </div>
            <div className="border-t border-ink/10 pt-4">{footer}</div>
          </aside>
        </div>
      )}

      <main className="min-w-0 px-4 py-8 sm:px-6 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
