"use client";

import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Circle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FocusHeading } from "@/components/ui/focus-heading";
import { Select } from "@/components/ui/select";
import { createDraft, useTemplates, type Draft } from "@/lib/api/drafts";
import { mapProblem } from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import { createRun, runErrorMessages } from "@/lib/api/runs";
import { useRouter } from "@/i18n/routing";
import { isApiError } from "@/lib/api/problem";
import { plannerAlert } from "@/lib/api/planner-errors";
import type { components } from "@/lib/api/schema";
import { isAiPlannerEnabled } from "@/lib/features";
import { clearWizardState, type WizardState } from "@/lib/wizard-state";
import { FormAlert } from "@/components/features/auth/form-alert";
import { SaveWorkflow } from "@/components/features/workflows/save-workflow";
import { AiPrompt } from "./ai-prompt";
import { PlannerExplanation } from "./planner-explanation";

export interface ReadyFile {
  id: string;
  displayName: string;
  detectedType?: components["schemas"]["File"]["detected_type"];
}

export interface DescribeStepProps {
  wsId: string;
  files: ReadyFile[];
  onBack: () => void;
  /** The choices to start from when the user comes back to this step. */
  saved?: Choices;
  onChange?: (choices: Choices) => void;
  onDraft?: (draft: Draft) => void;
}

export type Choices = Pick<WizardState, "templateId" | "assignments">;

/** design.md/plan P10.2: a template picker, then assign the uploaded files to its inputs. */
export function DescribeStep({
  wsId,
  files,
  onBack,
  saved,
  onChange,
  onDraft,
}: DescribeStepProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { data: templates } = useTemplates();
  const [choices, setChoices] = useState<Choices>(
    () => saved ?? { templateId: null, assignments: {} },
  );
  const { templateId, assignments } = choices;
  const [mode, setMode] = useState<"template" | "ai">("template");
  const [prompt, setPrompt] = useState("");
  const [shareSamples, setShareSamples] = useState(false);
  const aiEnabled = isAiPlannerEnabled();

  const template = templates?.find((item) => item.id === templateId);
  // Neither planner can read inside a ZIP yet, so it is never sent as an input.
  const inputs = files.filter((file) => file.detectedType !== "zip");

  function choose(next: Choices) {
    setChoices(next);
    onChange?.(next);
  }

  const mutation = useMutation({
    mutationFn: () => {
      if (mode === "ai") {
        return createDraft(
          {
            file_ids: inputs.map((file) => file.id),
            prompt: prompt.trim(),
            planner: "ai",
            share_samples: shareSamples,
          },
          { wsId },
        );
      }
      const fileIds = (template?.required_inputs ?? []).map(
        (_, index) => assignments[index],
      );
      return createDraft(
        {
          file_ids: fileIds,
          prompt: "",
          planner: "template",
          template_id: templateId,
          share_samples: false,
        },
        { wsId },
      );
    },
    onSuccess: ({ draft }) => onDraft?.(draft),
  });

  if (mutation.isSuccess) {
    return <DraftCreated wsId={wsId} draft={mutation.data.draft} />;
  }

  const apiError = isApiError(mutation.error) ? mutation.error : null;
  const fieldErrors = apiError ? mapFieldErrors(apiError.problem) : null;
  const planner = apiError ? plannerAlert(apiError, locale) : null;
  const formAlert: {
    messageKey: string;
    params?: Record<string, unknown>;
    correlationId?: string | null;
  } | null =
    planner ??
    (apiError && apiError.problem.code !== "VALIDATION_FAILED"
      ? mapProblem(apiError.problem)
      : (fieldErrors?.form[0] ?? null));
  const promptError = fieldErrors?.fields.prompt;
  const templateIdError = fieldErrors?.fields.template_id;
  const fileIdsError = fieldErrors?.fields.file_ids;

  const requiredInputs = template?.required_inputs ?? [];
  const isValid =
    mode === "ai"
      ? prompt.trim().length > 0 && inputs.length > 0
      : template !== undefined &&
        requiredInputs.length > 0 &&
        requiredInputs.every((_, index) => assignments[index]);

  return (
    <div className="flex flex-col gap-6">
      {formAlert ? (
        <FormAlert
          title={t(
            formAlert.messageKey,
            formAlert.params as Record<string, string | number> | undefined,
          )}
          correlationId={formAlert.correlationId ?? undefined}
          correlationIdLabel={t("errorView.reference")}
        />
      ) : null}

      {aiEnabled ? (
        <div
          role="group"
          aria-label={t("describe.ai.modeLabel")}
          className="grid gap-3 sm:grid-cols-2"
        >
          {(["template", "ai"] as const).map((value) => (
            <Button
              key={value}
              variant="secondary"
              aria-pressed={mode === value}
              className={mode === value ? "border-2 border-petrol" : ""}
              onClick={() => {
                setMode(value);
                setShareSamples(false);
              }}
            >
              {mode === value ? (
                <CheckCircle2 aria-hidden="true" size={18} strokeWidth={1.75} />
              ) : null}
              {t(
                value === "ai"
                  ? "describe.ai.useAi"
                  : "describe.ai.useTemplate",
              )}
            </Button>
          ))}
        </div>
      ) : null}

      {inputs.length < files.length ? (
        <p className="text-sm text-ink-muted">{t("describe.zipUnsupported")}</p>
      ) : null}

      {mode === "ai" ? (
        <AiPrompt
          files={inputs}
          prompt={prompt}
          onPrompt={setPrompt}
          shareSamples={shareSamples}
          onShareSamples={setShareSamples}
          error={
            promptError
              ? t(
                  promptError.messageKey,
                  promptError.params as Record<string, string | number>,
                )
              : undefined
          }
        />
      ) : null}

      <div
        role="radiogroup"
        hidden={mode === "ai"}
        aria-label={t("describe.chooseTemplate")}
        aria-describedby={templateIdError ? "template-id-error" : undefined}
        className="grid gap-3 sm:grid-cols-2"
      >
        {(templates ?? []).map((item) => {
          const checked = item.id === templateId;
          return (
            <div key={item.id} className="relative">
              <input
                type="radio"
                name="template"
                id={`template-${item.id}`}
                checked={checked}
                onChange={() =>
                  choose({ templateId: item.id, assignments: {} })
                }
                className="peer sr-only"
              />
              <label
                htmlFor={`template-${item.id}`}
                className="flex min-h-11 cursor-pointer flex-col gap-1 rounded-panel border-2 border-line p-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-focus-ring peer-checked:border-petrol"
              >
                <span className="flex items-center gap-2 font-medium text-ink">
                  {checked ? (
                    <CheckCircle2
                      aria-hidden="true"
                      size={18}
                      strokeWidth={1.75}
                      className="text-petrol"
                    />
                  ) : (
                    <Circle aria-hidden="true" size={18} strokeWidth={1.75} />
                  )}
                  {t(item.title_key)}
                </span>
                <span className="text-sm text-ink-muted">
                  {t(item.description_key)}
                </span>
              </label>
            </div>
          );
        })}
      </div>
      {mode === "template" && templateIdError ? (
        <p id="template-id-error" className="text-sm text-missing">
          {t(
            templateIdError.messageKey,
            templateIdError.params as Record<string, string | number>,
          )}
        </p>
      ) : null}

      {mode === "template" && template ? (
        <div className="flex flex-col gap-3">
          {requiredInputs.map((input, index) => {
            const usedElsewhere = new Set(
              Object.entries(assignments)
                .filter(([slot]) => Number(slot) !== index)
                .map(([, fileId]) => fileId),
            );
            const fieldError = fieldErrors?.fields[`file_ids.${index}`];
            return (
              <Select
                key={index}
                label={t(input.title_key)}
                placeholder={t("describe.selectFile")}
                value={assignments[index] ?? ""}
                onValueChange={(value) =>
                  choose({
                    templateId,
                    assignments: { ...assignments, [index]: value },
                  })
                }
                error={
                  fieldError
                    ? t(
                        fieldError.messageKey,
                        fieldError.params as Record<string, string | number>,
                      )
                    : undefined
                }
                options={inputs
                  .filter((file) => !usedElsewhere.has(file.id))
                  .map((file) => ({ value: file.id, label: file.displayName }))}
              />
            );
          })}
          {mode === "template" && fileIdsError ? (
            <p className="text-sm text-missing">
              {t(
                fileIdsError.messageKey,
                fileIdsError.params as Record<string, string | number>,
              )}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onBack}>
          {t("describe.back")}
        </Button>
        <Button
          disabled={!isValid || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending
            ? t("describe.creatingDraft")
            : t("describe.createDraft")}
        </Button>
      </div>
    </div>
  );
}

/** What a created draft shows, right after creating it and when the user comes back to it. */
export function DraftCreated({ wsId, draft }: { wsId: string; draft: Draft }) {
  const t = useTranslations();

  return (
    <div className="flex flex-col gap-3">
      <FocusHeading autoFocus className="text-lg font-semibold text-ink">
        {t("describe.draftCreatedHeading")}
      </FocusHeading>
      <PlannerExplanation draft={draft} />
      <p className="text-xs text-ink-muted">
        {t("describe.draftId")}{" "}
        <bdi className="select-all font-mono">{draft.id}</bdi>
      </p>
      <ReviewDraft wsId={wsId} draftId={draft.id} />
    </div>
  );
}

function ReviewDraft({ wsId, draftId }: { wsId: string; draftId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const review = useMutation({
    mutationFn: ({ draftId, key }: { draftId: string; key: string }) =>
      createRun(draftId, { wsId, idempotencyKey: key }),
    onSuccess: (run) => {
      // The run exists, so the wizard is done with what it saved.
      clearWizardState(wsId);
      router.push(`/runs/${encodeURIComponent(run.id)}/review`);
    },
  });

  return (
    <>
      {review.isError && (
        <ul role="alert">
          {runErrorMessages(review.error).map((message, index) => (
            <li key={index}>
              {t(
                message.messageKey,
                "params" in message
                  ? (message.params as Record<string, string | number>)
                  : undefined,
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={review.isPending || review.isSuccess}
          onClick={() => review.mutate({ draftId, key: crypto.randomUUID() })}
        >
          {review.isPending
            ? t("runReview.openingReview")
            : t("describe.review")}
        </Button>
        <SaveWorkflow wsId={wsId} draftId={draftId} />
      </div>
    </>
  );
}
