import type { ReactNode } from "react";
import { meQuery, Prefetched } from "@/components/providers/prefetched";
import { AppShell } from "@/components/shell/app-shell";
import { SessionGuard } from "@/components/shell/session-guard";
import { serverGet } from "@/lib/api/server";
import { ServerMe } from "@/lib/api/server-me";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const hasMe = (await serverGet(meQuery[1])) !== undefined;
  return (
    <Prefetched queries={[meQuery]}>
      <ServerMe value={hasMe}>
        <SessionGuard />
        <AppShell>{children}</AppShell>
      </ServerMe>
    </Prefetched>
  );
}
