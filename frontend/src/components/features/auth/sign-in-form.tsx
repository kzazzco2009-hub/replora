"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Info, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/routing";
import { getApiClient } from "@/lib/api/client";
import { mapProblem, PROBLEM_MESSAGE_KEYS } from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import { isApiError } from "@/lib/api/problem";
import { meQueryKey } from "@/lib/api/use-me";
import { safeReturnTo } from "@/lib/safe-return-to";
import { useMounted } from "@/lib/use-mounted";
import { AuthCard } from "./auth-card";
import { FormAlert } from "./form-alert";
export function SignInForm() {
  const t = useTranslations();
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  // Read from the DOM: text typed before React loads never reaches state.
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  // Before React loads, a submit would only reload the page.
  const ready = useMounted();
  const [isLeaving, startTransition] = useTransition();
  const notice =
    searchParams.get("sessionExpired") === "1"
      ? "errors.problem.UNAUTHENTICATED"
      : searchParams.get("accountDeleted") === "1"
        ? "account.deletedNotice"
        : null;

  const mutation = useMutation({
    mutationFn: async () => {
      const { data } = await getApiClient().POST("/api/v1/auth/login", {
        body: {
          email: emailRef.current!.value,
          password: passwordRef.current!.value,
        },
      });
      return data;
    },
    onSuccess: (data) => {
      const returnTo = searchParams.get("returnTo");
      const query = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
      if (data && "mfa_required" in data) {
        startTransition(() => router.replace(`/${locale}/mfa${query}`));
        return;
      }
      queryClient.invalidateQueries({ queryKey: meQueryKey });
      const next = safeReturnTo(returnTo, locale) ?? `/${locale}`;
      startTransition(() => router.replace(next));
    },
  });

  const busy = mutation.isPending || isLeaving;

  // After the render that shows the errors: the first invalid field, else the alert.
  useEffect(() => {
    if (!mutation.error) return;
    const invalid = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    (invalid ?? alertRef.current)?.focus();
  }, [mutation.error]);

  const apiError = isApiError(mutation.error) ? mutation.error : null;
  const isNetworkError = mutation.error != null && !apiError;
  const fieldErrors = apiError ? mapFieldErrors(apiError.problem) : null;
  const formAlert: {
    messageKey: string;
    params?: Record<string, unknown>;
    correlationId?: string | null;
  } | null = isNetworkError
    ? { messageKey: "errors.network" }
    : apiError && apiError.problem.code !== "VALIDATION_FAILED"
      ? mapProblem(apiError.problem)
      : (fieldErrors?.form[0] ??
        (searchParams.get("challengeExpired") === "1"
          ? { messageKey: PROBLEM_MESSAGE_KEYS.MFA_CHALLENGE_INVALID }
          : null));

  function fieldMessage(name: string) {
    const field = fieldErrors?.fields[name];
    return field
      ? t(field.messageKey, field.params as Record<string, string | number>)
      : undefined;
  }

  return (
    <AuthCard heading={t("auth.signIn.heading")}>
      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-panel border border-line bg-surface-raised p-3 text-sm text-ink"
        >
          <Info
            aria-hidden="true"
            size={20}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-ink-muted"
          />
          <p>{t(notice)}</p>
        </div>
      ) : null}
      <form
        ref={formRef}
        // Never GET: credentials must not be able to reach a URL.
        method="post"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) mutation.mutate();
        }}
      >
        {formAlert ? (
          <div ref={alertRef} tabIndex={-1}>
            <FormAlert
              title={t(
                formAlert.messageKey,
                formAlert.params as Record<string, string | number> | undefined,
              )}
              correlationId={formAlert.correlationId ?? undefined}
              correlationIdLabel={t("errorView.reference")}
            />
          </div>
        ) : null}
        <Input
          label={t("auth.signIn.emailLabel")}
          type="email"
          autoComplete="email"
          required
          ref={emailRef}
          error={fieldMessage("email")}
        />
        <Input
          label={t("auth.signIn.passwordLabel")}
          type="password"
          autoComplete="current-password"
          required
          ref={passwordRef}
          error={fieldMessage("password")}
        />
        {/* No fade out of disabled: the half-faded label fails contrast. */}
        <Button
          type="submit"
          className="transition-none"
          aria-busy={busy}
          disabled={!ready || busy}
        >
          {busy ? (
            <Loader2
              aria-hidden="true"
              size={16}
              strokeWidth={1.75}
              className="animate-spin motion-reduce:animate-none"
            />
          ) : null}
          {busy ? t("auth.signIn.submitPending") : t("auth.signIn.submit")}
        </Button>
        <div className="flex items-center justify-between gap-2 text-sm">
          <Link
            href="/sign-up"
            className="inline-flex min-h-11 items-center font-medium text-petrol hover:underline"
          >
            {t("auth.signIn.createAccount")}
          </Link>
          <Link
            href="/forgot-password"
            className="inline-flex min-h-11 items-center text-ink-muted hover:underline"
          >
            {t("auth.signIn.forgotPassword")}
          </Link>
        </div>
      </form>
    </AuthCard>
  );
}
