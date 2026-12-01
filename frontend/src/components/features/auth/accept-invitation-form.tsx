"use client";

import { useTranslations } from "next-intl";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { mapProblem } from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import { useAcceptInvitation } from "@/lib/api/invitations";
import { isApiError } from "@/lib/api/problem";
import { useMe } from "@/lib/api/use-me";
import { safeReturnTo } from "@/lib/safe-return-to";
import { AuthCard } from "./auth-card";
import { FormAlert } from "./form-alert";

interface AlertMessage {
  messageKey: string;
  params?: Record<string, unknown>;
}

/**
 * RATE_LIMITED shows the Retry-After seconds when the client exposed one,
 * a 422 body-shape error shows its form-level message, everything else
 * (including an undocumented 403/409 code) falls back to mapProblem.
 */
function acceptErrorMessage(error: unknown): AlertMessage {
  if (!isApiError(error)) return { messageKey: "errors.generic" };
  if (error.problem.code === "RATE_LIMITED") {
    const seconds = Number(error.retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return {
        messageKey: "invitations.acceptRateLimitedSeconds",
        params: { seconds },
      };
    }
  }
  if (error.problem.code === "VALIDATION_FAILED") {
    const [formError] = mapFieldErrors(error.problem).form;
    if (formError) return formError;
  }
  return mapProblem(error.problem);
}

export function AcceptInvitationForm() {
  const t = useTranslations();
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const me = useMe();
  const accept = useAcceptInvitation();
  const alertRef = useRef<HTMLDivElement>(null);

  // Captured once: the token must stay usable after it's stripped from the
  // URL below, so later reads go through this, never through searchParams.
  const [token] = useState(() => searchParams.get("token"));

  useEffect(() => {
    if (token)
      router.replace(`/${locale}/invitations/accept`, { scroll: false });
  }, [token, locale, router]);

  const redirectToSignIn = useCallback(() => {
    const selfPath = token
      ? `/${locale}/invitations/accept?token=${encodeURIComponent(token)}`
      : `/${locale}/invitations/accept`;
    const signInUrl = new URL(`/${locale}/sign-in`, window.location.origin);
    const returnTo = safeReturnTo(selfPath, locale);
    if (returnTo) signInUrl.searchParams.set("returnTo", returnTo);
    router.replace(`${signInUrl.pathname}${signInUrl.search}`);
  }, [token, locale, router]);

  useEffect(() => {
    if (me.isError) redirectToSignIn();
  }, [me.isError, redirectToSignIn]);

  useEffect(() => {
    if (
      isApiError(accept.error) &&
      accept.error.problem.code === "UNAUTHENTICATED"
    ) {
      redirectToSignIn();
    }
  }, [accept.error, redirectToSignIn]);

  if (!token) {
    return (
      <AuthCard heading={t("invitations.acceptHeading")}>
        <FormAlert title={t("invitations.acceptMissingToken")} />
      </AuthCard>
    );
  }

  if (me.isPending || me.isError) {
    return (
      <AuthCard heading={t("invitations.acceptHeading")}>
        <p>{t("invitations.acceptLoading")}</p>
      </AuthCard>
    );
  }

  const apiError = isApiError(accept.error) ? accept.error : null;
  const alert =
    apiError && apiError.problem.code !== "UNAUTHENTICATED"
      ? acceptErrorMessage(apiError)
      : null;

  return (
    <AuthCard heading={t("invitations.acceptHeading")}>
      {alert ? (
        <div ref={alertRef} tabIndex={-1}>
          <FormAlert
            title={t(
              alert.messageKey,
              alert.params as Record<string, string | number> | undefined,
            )}
          />
        </div>
      ) : null}
      <p>{t("invitations.acceptBody")}</p>
      <Button
        type="button"
        aria-busy={accept.isPending}
        disabled={accept.isPending}
        onClick={() => {
          accept.mutate(token, {
            onSuccess: () => router.replace(`/${locale}`),
            onError: () =>
              requestAnimationFrame(() => alertRef.current?.focus()),
          });
        }}
      >
        {accept.isPending
          ? t("invitations.acceptSubmitPending")
          : t("invitations.acceptSubmit")}
      </Button>
    </AuthCard>
  );
}
