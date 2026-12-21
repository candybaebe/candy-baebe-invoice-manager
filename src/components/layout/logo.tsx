export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-blush-100 text-sm font-semibold text-blush-700">
        C
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-ink">Candy_baebe</span>
          <span className="block text-[11px] text-muted">Invoice Manager</span>
        </span>
      )}
    </span>
  );
}
