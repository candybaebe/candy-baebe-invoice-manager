import { Suspense } from "react";
import { AppShell } from "@/components/layout/sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { ToastProvider } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/card";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <AppShell
        footer={
          <Suspense fallback={<Skeleton className="mx-2 h-9" />}>
            <UserMenu />
          </Suspense>
        }
      >
        {children}
      </AppShell>
    </ToastProvider>
  );
}
