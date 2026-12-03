import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SessionGuard } from "@/components/shell/session-guard";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SessionGuard />
      <AppShell>{children}</AppShell>
    </>
  );
}
