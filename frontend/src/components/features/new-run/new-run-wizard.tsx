"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FocusHeading } from "@/components/ui/focus-heading";
import {
  DescribeStep,
  type ReadyFile,
} from "@/components/features/describe/describe-step";
import { UploadStep } from "@/components/features/upload/upload-step";
import { useUploadQueue } from "@/components/features/upload/use-upload-queue";

type WizardStep = "upload" | "describe";

export interface NewRunWizardProps {
  wsId: string;
  /** Preselected files (the onboarding sample bundle); skips straight to Describe. */
  initialFiles?: ReadyFile[];
}

/**
 * Owns the upload queue so it survives moving from Upload to Describe: one
 * page, one component tree, no route or context needed for two steps whose
 * state (a handful of already-`ready` server `File` records) already lives
 * in memory here. Review opens a separate route keyed by the created run ID.
 */
export function NewRunWizard({ wsId, initialFiles }: NewRunWizardProps) {
  const t = useTranslations("newRunWizard");
  const tUpload = useTranslations("upload");
  const { items, duplicates, addFiles, removeItem, retryItem } =
    useUploadQueue(wsId);
  const [step, setStep] = useState<WizardStep>(
    initialFiles && initialFiles.length > 0 ? "describe" : "upload",
  );
  // Focus the title only after the user moved: the first load keeps its natural focus.
  const [moved, setMoved] = useState(false);
  const go = (next: WizardStep) => {
    setMoved(true);
    setStep(next);
  };

  const uploadedFiles = items
    .filter((item) => item.status === "ready" && item.serverFile)
    .map((item) => ({
      id: item.serverFile!.id,
      displayName: item.serverFile!.display_name,
      detectedType: item.serverFile!.detected_type,
    }));
  const readyFiles = [...(initialFiles ?? []), ...uploadedFiles];

  return (
    <div className="flex flex-col gap-6">
      <FocusHeading
        key={step}
        as="h1"
        autoFocus={moved}
        className="text-xl font-semibold text-ink"
      >
        {step === "upload" ? tUpload("heading") : t("stepDescribe")}
      </FocusHeading>
      <ol
        className="flex items-center gap-2 text-sm"
        aria-label={t("stepsLabel")}
      >
        <li
          aria-current={step === "upload" ? "step" : undefined}
          className={
            step === "upload" ? "font-semibold text-ink" : "text-ink-muted"
          }
        >
          <bdi dir="ltr">1.</bdi> {t("stepUpload")}
        </li>
        <li aria-hidden="true" className="text-ink-muted">
          ──
        </li>
        <li
          aria-current={step === "describe" ? "step" : undefined}
          className={
            step === "describe" ? "font-semibold text-ink" : "text-ink-muted"
          }
        >
          <bdi dir="ltr">2.</bdi> {t("stepDescribe")}
        </li>
      </ol>

      {step === "upload" ? (
        <>
          <UploadStep
            items={items}
            duplicates={duplicates}
            addFiles={addFiles}
            removeItem={removeItem}
            retryItem={retryItem}
          />
          <Button
            className="self-start"
            disabled={readyFiles.length === 0}
            onClick={() => go("describe")}
          >
            {t("next")}
          </Button>
        </>
      ) : (
        <DescribeStep
          wsId={wsId}
          files={readyFiles}
          onBack={() => go("upload")}
        />
      )}
    </div>
  );
}
