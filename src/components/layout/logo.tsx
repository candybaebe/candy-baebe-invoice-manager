export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid h-9 w-9 -rotate-3 place-items-center rounded-md bg-white p-1 shadow-[0_4px_12px_-4px_rgb(60,80,120,0.4)]">
        <span className="grid h-full w-full place-items-center rounded-sm bg-gradient-to-br from-blush-100 to-blush-200 font-serif text-lg italic text-maroon">
          c
        </span>
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-tight text-ink">Candy_baebe</span>
          <span className="block font-serif text-[13px] italic text-ink-soft">invoice manager</span>
        </span>
      )}
    </span>
  );
}
