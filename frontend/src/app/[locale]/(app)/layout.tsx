import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { PreloadMe } from "@/components/shell/preload-me";
import { SessionGuard } from "@/components/shell/session-guard";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PreloadMe />
      <SessionGuard />
      <AppShell>{children}</AppShell>
    </>
  );
}
