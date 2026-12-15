import type { ReactNode } from "react";
import { SettingsBackLink } from "@/components/features/settings/settings-back-link";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsBackLink />
      {children}
    </>
  );
}
