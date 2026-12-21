import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { Logo } from "@/components/layout/logo";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      {/* Decorative polaroids, hidden on small screens */}
      <div aria-hidden className="pointer-events-none absolute top-[12%] left-[7%] hidden -rotate-6 rounded-md bg-white p-2.5 pb-8 shadow-xl lg:block">
        <div className="h-40 w-32 rounded-sm bg-gradient-to-br from-blush-100 via-blush-200 to-[#f7d3dd]" />
        <p className="absolute bottom-2 left-3 font-serif text-sm italic text-ink-soft">visa.png</p>
      </div>
      <div aria-hidden className="pointer-events-none absolute right-[8%] bottom-[14%] hidden rotate-3 rounded-md bg-white p-2.5 pb-8 shadow-xl lg:block">
        <div className="h-36 w-44 rounded-sm bg-gradient-to-br from-sky-200 via-sky-100 to-white" />
        <p className="absolute bottom-2 left-3 font-serif text-sm italic text-ink-soft">trip.jpg</p>
      </div>

      <div className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-8 text-5xl font-semibold leading-none tracking-[-0.04em] sm:text-6xl">
            welcome
            <br />
            <em className="highlight mt-1 inline-block font-serif text-[1.15em] font-normal tracking-normal">back</em>
          </h1>
          <p className="mt-4 text-sm text-ink-soft">Sign in to manage invoices and payments.</p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/90 shadow-[0_20px_60px_-20px_rgb(60,80,120,0.4)] backdrop-blur">
          <div className="flex items-center gap-1.5 border-b border-line bg-[#f5eff2] px-4 py-2.5" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-[#f28b8b]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#f5cf6a]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#8fd08f]" />
            <span className="ml-2 text-xs text-muted">sign-in</span>
          </div>
          <div className="p-6">
            <Suspense fallback={<div className="h-56" />}>
              <LoginForm />
            </Suspense>
          </div>
        </div>
        <p className="mt-6 text-center font-serif text-sm italic text-ink-soft">private workspace · Candy_baebe</p>
      </div>
    </main>
  );
}
