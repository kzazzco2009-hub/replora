"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FocusHeading } from "@/components/ui/focus-heading";
import {
  DescribeStep,
  type Choices,
} from "@/components/features/describe/describe-step";
import { UploadStep } from "@/components/features/upload/upload-step";
import { useUploadQueue } from "@/components/features/upload/use-upload-queue";
import type { UploadedFile } from "@/lib/api/upload";
import { writeWizardState, type WizardState } from "@/lib/wizard-state";

type WizardStep = "upload" | "describe";

export interface NewRunWizardProps {
  wsId: string;
  /** Files already on the server: the onboarding samples, or those saved before a refresh. */
  initialFiles?: UploadedFile[];
  saved?: WizardState | null;
}

/** The step to show for the one the URL asks for, given what there is to show. */
function stepFor(asked: string, hasFiles: boolean): WizardStep {
  return hasFiles && asked === "describe" ? "describe" : "upload";
}

/** This page's query with `step` set; other parameters (the sample ids) stay. */
function stepUrl(step: WizardStep) {
  const params = new URLSearchParams(window.location.search);
  params.set("step", step);
  return `?${params}`;
}

/** Pushed, so the browser's back and forward move between the steps. */
function goTo(step: WizardStep) {
  window.history.pushState(null, "", stepUrl(step));
}

/**
 * Upload and Describe on one page: the step is in `?step=`, and the ids needed to come
 * back after a refresh are saved for this tab. Review opens a route keyed by the run ID.
 */
export function NewRunWizard({ wsId, initialFiles, saved }: NewRunWizardProps) {
  const t = useTranslations("newRunWizard");
  const tUpload = useTranslations("upload");
  const { items, duplicates, addFiles, removeItem, retryItem } = useUploadQueue(
    wsId,
    initialFiles,
  );
  const [choices, setChoices] = useState<Choices>(() => ({
    templateId: saved?.templateId ?? null,
    assignments: saved?.assignments ?? {},
  }));
  const [firstStep] = useState(initialFiles?.length ? "describe" : "upload");
  // Focus the title only after the user moved: the first load keeps its natural focus.
  const [moved, setMoved] = useState(false);
  const go = (next: WizardStep) => {
    setMoved(true);
    goTo(next);
  };

  const readyFiles = items
    .filter((item) => item.status === "ready" && item.serverFile)
    .map((item) => ({
      id: item.serverFile!.id,
      displayName: item.serverFile!.display_name,
      detectedType: item.serverFile!.detected_type,
    }));
  const hasFiles = readyFiles.length > 0;

  const asked = useSearchParams().get("step");
  const step = stepFor(asked ?? firstStep, hasFiles);

  // Keeps `?step=` true to what is shown.
  useEffect(() => {
    // The live URL can be ahead of this render (a click's `pushState`): leave that one alone.
    const live = new URLSearchParams(window.location.search).get("step");
    if (live !== asked || asked === step || (asked === null && !hasFiles)) {
      return;
    }
    window.history.replaceState(null, "", stepUrl(step));
  }, [asked, step, hasFiles]);

  useEffect(() => {
    const fileIds = items.flatMap((item) =>
      item.status === "ready" && item.serverFile ? [item.serverFile.id] : [],
    );
    writeWizardState(wsId, { ...choices, fileIds });
  }, [wsId, items, choices]);

  /** A choice can point at a file that has since been removed. */
  const assignments = Object.fromEntries(
    Object.entries(choices.assignments).filter(([, id]) =>
      readyFiles.some((file) => file.id === id),
    ),
  );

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
            disabled={!hasFiles}
            onClick={() => go("describe")}
          >
            {t("next")}
          </Button>
        </>
      ) : (
        <DescribeStep
          wsId={wsId}
          files={readyFiles}
          saved={{ ...choices, assignments }}
          onChange={setChoices}
          onBack={() => go("upload")}
        />
      )}
    </div>
  );
}
