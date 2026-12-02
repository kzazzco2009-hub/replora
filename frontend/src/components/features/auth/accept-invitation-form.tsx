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
 * RATE_LIMITED shows the Retry-After seconds when the client exposed one.
 * PERMISSION_DENIED here only ever means the invitation was sent to another
 * email (the backend's only 403 for this endpoint), so it gets its own
 * message instead of the role-based generic one. A 422 body-shape error
 * shows its form-level message. Everything else (TOKEN_INVALID for an
 * unknown, expired, cancelled or already-used token; NOT_IMPLEMENTED; …)
 * falls back to mapProblem. There is no 409: a caller who is already a
 * member gets 200 back, the same success path as a new join.
 */
function acceptErrorMessage(error: unknown): AlertMessage {
  if (!isApiError(error)) return { messageKey: "errors.network" };
  if (error.problem.code === "RATE_LIMITED") {
    const seconds = Number(error.retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return {
        messageKey: "invitations.acceptRateLimitedSeconds",
        params: { seconds },
      };
    }
  }
  if (error.problem.code === "PERMISSION_DENIED") {
    return { messageKey: "invitations.acceptWrongEmail" };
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
    if (token) router.replace(`/${locale}/invite`, { scroll: false });
  }, [token, locale, router]);

  const redirectToSignIn = useCallback(() => {
    const selfPath = token
      ? `/${locale}/invite?token=${encodeURIComponent(token)}`
      : `/${locale}/invite`;
    const signInUrl = new URL(`/${locale}/sign-in`, window.location.origin);
    const returnTo = safeReturnTo(selfPath, locale);
    if (returnTo) signInUrl.searchParams.set("returnTo", returnTo);
    router.replace(`${signInUrl.pathname}${signInUrl.search}`);
  }, [token, locale, router]);

  const meApiError = isApiError(me.error) ? me.error : null;
  const meUnauthenticated = meApiError?.problem.code === "UNAUTHENTICATED";

  useEffect(() => {
    if (meUnauthenticated) redirectToSignIn();
  }, [meUnauthenticated, redirectToSignIn]);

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

  if (me.isPending || meUnauthenticated) {
    return (
      <AuthCard heading={t("invitations.acceptHeading")}>
        <p>{t("invitations.acceptLoading")}</p>
      </AuthCard>
    );
  }

  if (me.isError) {
    const meAlert = meApiError
      ? mapProblem(meApiError.problem)
      : { messageKey: "errors.network" };
    return (
      <AuthCard heading={t("invitations.acceptHeading")}>
        <FormAlert title={t(meAlert.messageKey)} />
        <Button type="button" onClick={() => me.refetch()}>
          {t("errorView.retry")}
        </Button>
      </AuthCard>
    );
  }

  const apiError = isApiError(accept.error) ? accept.error : null;
  const alert =
    accept.error && apiError?.problem.code !== "UNAUTHENTICATED"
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
