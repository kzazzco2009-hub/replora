"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FocusHeading } from "@/components/ui/focus-heading";
import { Skeleton } from "@/components/ui/skeleton";
import {
  LazyDescribeStep,
  LazyDraftCreated,
  loadDescribe,
} from "@/components/features/describe/lazy-describe";
import { UploadStep } from "@/components/features/upload/upload-step";
import { useUploadQueue } from "@/components/features/upload/use-upload-queue";
import { draftQueryKey, useDraft, type Draft } from "@/lib/api/drafts";
import type { UploadedFile } from "@/lib/api/upload";
import { writeWizardState, type WizardState } from "@/lib/wizard-state";

type WizardStep = "upload" | "describe" | "draft";

export interface NewRunWizardProps {
  wsId: string;
  /** Files already on the server: the onboarding samples, or those saved before a refresh. */
  initialFiles?: UploadedFile[];
  saved?: WizardState | null;
}

/** The step to show for the one the URL asks for, given what there is to show. */
function stepFor(
  asked: string,
  hasFiles: boolean,
  hasDraft: boolean,
): WizardStep {
  if (!hasFiles || (asked !== "describe" && asked !== "draft")) return "upload";
  return asked === "draft" && hasDraft ? "draft" : "describe";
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
 * Upload, Describe and the created draft on one page: the step is in `?step=`, and the ids
 * needed to come back are saved for this tab. Review opens a route keyed by the run ID.
 */
export function NewRunWizard({ wsId, initialFiles, saved }: NewRunWizardProps) {
  const t = useTranslations("newRunWizard");
  const tUpload = useTranslations("upload");
  const queryClient = useQueryClient();
  const { items, duplicates, addFiles, removeItem, retryItem } = useUploadQueue(
    wsId,
    initialFiles,
  );
  const [plan, setPlan] = useState(() => ({
    templateId: saved?.templateId ?? null,
    assignments: saved?.assignments ?? {},
    draftId: saved?.draftId ?? null,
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

  const draft = useDraft(wsId, plan.draftId);
  const asked = useSearchParams().get("step");
  const step = stepFor(
    asked ?? firstStep,
    hasFiles,
    plan.draftId !== null && !draft.isError,
  );

  // Keeps `?step=` true to what is shown, so a refresh or Back returns to it.
  useEffect(() => {
    // The live URL can be ahead of this render (a click's `pushState`): leave that one alone.
    const live = new URLSearchParams(window.location.search).get("step");
    if (live !== asked || asked === step || (asked === null && !hasFiles)) {
      return;
    }
    window.history.replaceState(null, "", stepUrl(step));
  }, [asked, step, hasFiles]);

  // The next step's code loads while the user is still on this one.
  useEffect(() => {
    if (hasFiles) void loadDescribe();
  }, [hasFiles]);

  useEffect(() => {
    const fileIds = items.flatMap((item) =>
      item.status === "ready" && item.serverFile ? [item.serverFile.id] : [],
    );
    writeWizardState(wsId, { ...plan, fileIds });
  }, [wsId, items, plan]);

  /** A draft may have read the removed file, so it is not offered again. */
  function remove(...args: Parameters<typeof removeItem>) {
    removeItem(...args);
    setPlan((current) => ({ ...current, draftId: null }));
  }

  function showDraft(created: Draft) {
    queryClient.setQueryData(draftQueryKey(wsId, created.id), created);
    setPlan((current) => ({ ...current, draftId: created.id }));
    goTo("draft");
  }

  /** A choice can point at a file that has since been removed. */
  const assignments = Object.fromEntries(
    Object.entries(plan.assignments).filter(([, id]) =>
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
          1. {t("stepUpload")}
        </li>
        <li aria-hidden="true" className="text-ink-muted">
          ──
        </li>
        <li
          aria-current={step !== "upload" ? "step" : undefined}
          className={
            step !== "upload" ? "font-semibold text-ink" : "text-ink-muted"
          }
        >
          2. {t("stepDescribe")}
        </li>
      </ol>

      {step === "upload" ? (
        <>
          <UploadStep
            items={items}
            duplicates={duplicates}
            addFiles={addFiles}
            removeItem={remove}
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
      ) : step === "describe" ? (
        <LazyDescribeStep
          wsId={wsId}
          files={readyFiles}
          saved={{ templateId: plan.templateId, assignments }}
          onChange={(choices) => setPlan({ ...choices, draftId: null })}
          onDraft={showDraft}
          onBack={() => go("upload")}
        />
      ) : draft.data ? (
        <LazyDraftCreated wsId={wsId} draft={draft.data} />
      ) : (
        <Skeleton variant="card" aria-label={t("stepDescribe")} />
      )}
    </div>
  );
}
