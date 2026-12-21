import type { SVGProps } from "react";

function Icon({ d, ...props }: SVGProps<SVGSVGElement> & { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" width={18} height={18} aria-hidden {...props}>
      <path d={d} />
    </svg>
  );
}

export const icons = {
  dashboard: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-3H4z" />,
  customers: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74" />,
  invoices: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5" />,
  create: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M12 5v14M5 12h14" />,
  services: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01" />,
  payments: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M3 6h18v12H3zM3 10h18M7 15h3" />,
  reports: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  settings: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />,
  menu: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M4 7h16M4 12h16M4 17h16" />,
  close: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M6 6l12 12M18 6 6 18" />,
  logout: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  search: (p: SVGProps<SVGSVGElement>) => <Icon {...p} d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />,
};
