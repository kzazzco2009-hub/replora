"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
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

export function SignUpForm() {
  const t = useTranslations();
  const locale = useLocale() as "ar" | "en";

  // Read from the DOM: text typed before React loads never reaches state.
  const emailRef = useRef<HTMLInputElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  // Before React loads, a submit would only reload the page.
  const ready = useMounted();
  const [submitted, setSubmitted] = useState(false);

  const mutation = useMutation({
    mutationFn: () => {
      // ICU says Etc/Unknown when it cannot tell; the backend rejects it.
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return getApiClient().POST("/api/v1/auth/register", {
        body: {
          email: emailRef.current!.value,
          password: passwordRef.current!.value,
          display_name: displayNameRef.current!.value,
          locale,
          timezone: zone && zone !== "Etc/Unknown" ? zone : undefined,
        },
      });
    },
    onSuccess: () => setSubmitted(true),
  });
  const { formRef, alertRef, fieldChecks, check } = useFormErrors(
    mutation.error,
  );

  // S-26: this is the one success state for every address, used or not.
  if (submitted) {
    return (
      <AuthCard heading={t("auth.signUp.checkEmailHeading")}>
        <p role="status" className="text-sm text-ink-muted">
          {t("auth.signUp.checkEmailBody")}
        </p>
        <Link
          href="/sign-in"
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-petrol underline"
        >
          {t("auth.signUp.backToSignIn")}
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
    <AuthCard heading={t("auth.signUp.heading")}>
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
          label={t("auth.signUp.emailLabel")}
          name="email"
          type="email"
          autoComplete="email"
          required
          ref={emailRef}
          error={fieldMessage("email")}
        />
        <Input
          label={t("auth.signUp.displayNameLabel")}
          name="display_name"
          autoComplete="name"
          required
          ref={displayNameRef}
          error={fieldMessage("display_name")}
        />
        <Input
          label={t("auth.signUp.passwordLabel")}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          ref={passwordRef}
          error={fieldMessage("password")}
        />
        <p className="text-sm text-ink-muted">
          {t.rich("auth.signUp.legal", {
            terms: (text) => (
              <Link href="/terms" className="text-petrol underline">
                {text}
              </Link>
            ),
            privacy: (text) => (
              <Link href="/privacy" className="text-petrol underline">
                {text}
              </Link>
            ),
          })}
        </p>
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
            ? t("auth.signUp.submitPending")
            : t("auth.signUp.submit")}
        </Button>
        <Link
          href="/sign-in"
          className="inline-flex min-h-11 items-center text-sm text-ink-muted underline"
        >
          {t("auth.signUp.haveAccount")}
        </Link>
      </form>
    </AuthCard>
  );
}
