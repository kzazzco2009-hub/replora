"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import { useEffect } from "react";
import { onSessionExpired } from "@/lib/api/session";
import { safeReturnTo } from "@/lib/safe-return-to";

/**
 * Subscribes to session.ts's onSessionExpired, which already fires only on
 * a definitive 401 (the refresh call itself failed) — never on a 5xx,
 * network error or 429 from refresh. Clears cached data and sends the user
 * to sign-in with a safe return-to, skipping entirely if the current page
 * is itself an auth page (safeReturnTo then returns null, same rule it
 * uses to keep a post-login return-to out of those pages).
 */
export function SessionGuard() {
  const { locale } = useParams<{ locale: string }>();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    return onSessionExpired(() => {
      const search = searchParams.toString();
      const currentPath = search ? `${pathname}?${search}` : pathname;
      const returnTo = safeReturnTo(currentPath, locale);
      if (!returnTo) return;

      queryClient.clear();
      const signInUrl = new URL(`/${locale}/sign-in`, window.location.origin);
      signInUrl.searchParams.set("returnTo", returnTo);
      signInUrl.searchParams.set("sessionExpired", "1");
      router.replace(`${signInUrl.pathname}${signInUrl.search}`);
    });
  }, [locale, pathname, searchParams, router, queryClient]);

  return null;
}
