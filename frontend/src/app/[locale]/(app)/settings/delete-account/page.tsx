"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import { Input } from "@/components/ui/input";
import { deleteAccount } from "@/lib/api/account";
import { mapProblem } from "@/lib/api/error-messages";
import { isApiError } from "@/lib/api/problem";
import { endSession } from "@/lib/api/session";

const consequences = ["signedOut", "personal", "shared"] as const;
const dangerButton = "border-missing text-missing";

export default function DeleteAccountPage() {
  const t = useTranslations("account");
  const tAll = useTranslations();
  const { locale } = useParams<{ locale: string }>();
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const mutation = useMutation({
    mutationFn: () => deleteAccount(password),
    onSuccess: () => {
      endSession();
      client.clear();
      router.replace(`/${locale}/sign-in?accountDeleted=1`);
    },
  });
  const problem = isApiError(mutation.error)
    ? mapProblem(mutation.error.problem)
    : null;

  function onOpenChange(next: boolean) {
    if (mutation.isPending) return;
    setOpen(next);
    setPassword("");
    mutation.reset();
  }

  return (
    <div className="grid gap-4 [max-inline-size:36rem]">
      <h1 className="text-xl font-semibold">{t("heading")}</h1>
      <section
        aria-labelledby="danger-zone"
        className="grid justify-items-start gap-3 rounded-panel border-2 border-missing p-4"
      >
        <h2
          id="danger-zone"
          className="flex items-center gap-2 font-semibold text-missing"
        >
          <AlertTriangle aria-hidden="true" size={20} strokeWidth={1.75} />
          {t("dangerZone")}
        </h2>
        <p>{t("summary")}</p>
        <Button
          variant="secondary"
          className={dangerButton}
          onClick={() => setOpen(true)}
        >
          <Trash2 aria-hidden="true" size={18} />
          {t("open")}
        </Button>
      </section>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t("dialogTitle")}
        closeLabel={t("close")}
        description={t("dialogDescription")}
      >
        <ul className="list-disc ps-5 text-sm">
          {consequences.map((key) => (
            <li key={key}>{t(`consequences.${key}`)}</li>
          ))}
        </ul>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate();
          }}
        >
          {mutation.isError && (
            <FormAlert
              title={tAll(problem?.messageKey ?? "errors.generic")}
              correlationId={problem?.correlationId ?? undefined}
              correlationIdLabel={tAll("errorView.reference")}
            />
          )}
          <Input
            label={tAll("auth.signIn.passwordLabel")}
            type="password"
            autoComplete="current-password"
            maxLength={256}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              variant="secondary"
              className={dangerButton}
              disabled={mutation.isPending}
              aria-busy={mutation.isPending}
            >
              {mutation.isPending ? (
                <Loader2
                  aria-hidden="true"
                  size={16}
                  strokeWidth={1.75}
                  className="animate-spin motion-reduce:animate-none"
                />
              ) : (
                <Trash2 aria-hidden="true" size={18} />
              )}
              {t(mutation.isPending ? "pending" : "confirm")}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
