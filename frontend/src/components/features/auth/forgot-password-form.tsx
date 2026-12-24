"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/routing";
import { getApiClient } from "@/lib/api/client";
import { mapProblem } from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import { isApiError } from "@/lib/api/problem";
import { useMounted } from "@/lib/use-mounted";
import { AuthCard } from "./auth-card";
import { FormAlert } from "./form-alert";
import { useFormErrors } from "./use-form-errors";

export function ForgotPasswordForm() {
  const t = useTranslations();

  // Read from the DOM: text typed before React loads never reaches state.
  const emailRef = useRef<HTMLInputElement>(null);
  // Before React loads, a submit would only reload the page.
  const ready = useMounted();
  const [submitted, setSubmitted] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      getApiClient().POST("/api/v1/auth/password/forgot", {
        body: { email: emailRef.current!.value },
      }),
    onSuccess: () => setSubmitted(true),
  });
  const { formRef, alertRef, fieldChecks, check } = useFormErrors(
    mutation.error,
  );

  // S-26: the backend always answers 202, used address or not — one neutral
  // success screen either way.
  if (submitted) {
    return (
      <AuthCard heading={t("auth.forgotPassword.checkEmailHeading")}>
        <p role="status" className="text-sm text-ink-muted">
          {t("auth.forgotPassword.checkEmailBody")}
        </p>
        <Link
          href="/sign-in"
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-petrol hover:underline"
        >
          {t("auth.forgotPassword.backToSignIn")}
        </Link>
      </AuthCard>
    );
  }

  const apiError = isApiError(mutation.error) ? mutation.error : null;
  const fieldErrors = apiError ? mapFieldErrors(apiError.problem) : null;
  const formAlert: {
    messageKey: string;
    params?: Record<string, unknown>;
    correlationId?: string | null;
  } | null =
    mutation.isError && !apiError
      ? { messageKey: "errors.network" }
      : apiError && apiError.problem.code !== "VALIDATION_FAILED"
        ? mapProblem(apiError.problem)
        : (fieldErrors?.form[0] ?? null);

  function fieldMessage(name: string) {
    if (fieldChecks[name]) return t(fieldChecks[name]);
    const field = fieldErrors?.fields[name];
    return field
      ? t(field.messageKey, field.params as Record<string, string | number>)
      : undefined;
  }

  return (
    <AuthCard heading={t("auth.forgotPassword.heading")}>
      <form
        ref={formRef}
        noValidate
        // Never GET: what is typed must not be able to reach a URL.
        method="post"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (mutation.isPending) return;
          if (check()) mutation.mutate();
          else mutation.reset();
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
          label={t("auth.forgotPassword.emailLabel")}
          name="email"
          type="email"
          autoComplete="email"
          required
          ref={emailRef}
          error={fieldMessage("email")}
        />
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
            ? t("auth.forgotPassword.submitPending")
            : t("auth.forgotPassword.submit")}
        </Button>
        <Link
          href="/sign-in"
          className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:underline"
        >
          {t("auth.forgotPassword.backToSignIn")}
        </Link>
      </form>
    </AuthCard>
  );
}
