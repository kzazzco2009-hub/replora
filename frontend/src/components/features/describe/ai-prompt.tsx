"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { ReadyFile } from "./describe-step";

const PROMPT_MAX_LENGTH = 4000;
const examples = ["match", "differ", "unmatched"] as const;

export interface AiPromptProps {
  files: ReadyFile[];
  prompt: string;
  onPrompt: (value: string) => void;
  shareSamples: boolean;
  onShareSamples: (value: boolean) => void;
  error?: string;
}

/** The free-text prompt, example prompts, sample-rows consent and the always-visible AI disclosure. */
export function AiPrompt({
  files,
  prompt,
  onPrompt,
  shareSamples,
  onShareSamples,
  error,
}: AiPromptProps) {
  const t = useTranslations("describe.ai");
  const id = useId();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {t("promptLabel")}
        </label>
        <textarea
          id={id}
          rows={4}
          required
          maxLength={PROMPT_MAX_LENGTH}
          value={prompt}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onPrompt(event.target.value)}
          className={`rounded-control border bg-surface p-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${error ? "border-missing" : "border-line"}`}
        />
        <p id={`${id}-error`} className="text-sm text-missing">
          {error}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ink">{t("examplesHeading")}</p>
        {examples.map((key) => (
          <Button
            key={key}
            variant="secondary"
            className="h-auto justify-start py-2 text-start"
            onClick={() => onPrompt(t(`examples.${key}`))}
          >
            {t(`examples.${key}`)}
          </Button>
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        {t("filesUsed")}{" "}
        <bdi>{files.map((file) => file.displayName).join(", ")}</bdi>
      </p>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={shareSamples}
          onChange={(event) => onShareSamples(event.target.checked)}
          className="size-5"
        />
        {t("consent")}
      </label>
      <section
        aria-labelledby={`${id}-disclosure`}
        className="flex flex-col gap-1 rounded-panel border border-line bg-surface-raised p-3 text-sm text-ink"
      >
        <h3 id={`${id}-disclosure`} className="font-semibold">
          {t("disclosureHeading")}
        </h3>
        <p>{t("disclosureDefault")}</p>
        <p>{t(shareSamples ? "samplesOn" : "samplesOff")}</p>
        <p className="text-ink-muted">{t("safety")}</p>
      </section>
    </div>
  );
}
