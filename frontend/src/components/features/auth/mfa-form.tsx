"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApiClient } from "@/lib/api/client";
import { mapProblem } from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import { isApiError } from "@/lib/api/problem";
import { meQueryKey } from "@/lib/api/use-me";
import { normalizeDigits } from "@/lib/normalize-digits";
import { safeReturnTo } from "@/lib/safe-return-to";
import { useMounted } from "@/lib/use-mounted";
import { AuthCard } from "./auth-card";
import { FormAlert } from "./form-alert";
import { useFormErrors } from "./use-form-errors";

function signInPath(
  locale: string,
  returnTo: string | null,
  expired?: boolean,
) {
  const params = new URLSearchParams();
  if (returnTo) params.set("returnTo", returnTo);
  if (expired) params.set("challengeExpired", "1");
  const query = params.toString();
  return `/${locale}/sign-in${query ? `?${query}` : ""}`;
}

export function MfaForm() {
  const t = useTranslations();
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const returnTo = searchParams.get("returnTo");

  const [useRecovery, setUseRecovery] = useState(false);
  // Read from the DOM: text typed before React loads never reaches state.
  const codeRef = useRef<HTMLInputElement>(null);
  // Before React loads, a submit would only reload the page.
  const ready = useMounted();

  const mutation = useMutation({
    mutationFn: async () => {
      const body = useRecovery
        ? { recovery_code: codeRef.current!.value }
        : { code: normalizeDigits(codeRef.current!.value) };
      const { data } = await getApiClient().POST("/api/v1/auth/mfa/challenge", {
        body,
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: meQueryKey });
      router.replace(safeReturnTo(returnTo, locale) ?? `/${locale}`);
    },
    onError: (error) => {
      if (isApiError(error) && error.problem.code === "MFA_CHALLENGE_INVALID") {
        router.replace(signInPath(locale, returnTo, true));
      }
    },
  });

  const { formRef, alertRef } = useFormErrors(mutation.error);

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
      : (fieldErrors?.form[0] ?? null);

  function fieldMessage(name: string) {
    const field = fieldErrors?.fields[name];
    return field
      ? t(field.messageKey, field.params as Record<string, string | number>)
      : undefined;
  }

  return (
    <AuthCard heading={t("auth.mfa.heading")}>
      <form
        ref={formRef}
        // Never GET: what is typed must not be able to reach a URL.
        method="post"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate();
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
        {useRecovery ? (
          <Input
            key="recovery"
            label={t("auth.mfa.recoveryLabel")}
            autoComplete="off"
            required
            ref={codeRef}
            error={fieldMessage("recovery_code")}
          />
        ) : (
          <Input
            key="code"
            label={t("auth.mfa.codeLabel")}
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            ref={codeRef}
            onChange={(event) => {
              event.target.value = normalizeDigits(event.target.value);
            }}
            error={fieldMessage("code")}
          />
        )}
        <button
          type="button"
          onClick={() => setUseRecovery((value) => !value)}
          className="min-h-11 self-start text-sm font-medium text-petrol underline-offset-2 hover:underline"
        >
          {useRecovery ? t("auth.mfa.useCode") : t("auth.mfa.useRecovery")}
        </button>
        <Button
          type="submit"
          className="transition-none"
          aria-busy={mutation.isPending}
          disabled={!ready || mutation.isPending}
        >
          {mutation.isPending ? (
            <Loader2
              aria-hidden="true"
              size={16}
              strokeWidth={1.75}
              className="animate-spin motion-reduce:animate-none"
            />
          ) : null}
          {mutation.isPending
            ? t("auth.mfa.submitPending")
            : t("auth.mfa.submit")}
        </Button>
        <button
          type="button"
          onClick={() => router.replace(signInPath(locale, returnTo))}
          className="min-h-11 self-start text-sm font-medium text-ink-muted underline-offset-2 hover:underline"
        >
          {t("auth.mfa.back")}
        </button>
      </form>
    </AuthCard>
  );
}
