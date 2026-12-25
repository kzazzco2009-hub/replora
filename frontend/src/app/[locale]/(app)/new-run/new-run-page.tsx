"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { NewRunWizard } from "@/components/features/new-run/new-run-wizard";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { getFile, parseSampleFileIds, resolvedFilesKey } from "@/lib/api/files";
import { useMe } from "@/lib/api/use-me";
import { useCan } from "@/lib/use-can";
import { useMounted } from "@/lib/use-mounted";
import { readWizardState } from "@/lib/wizard-state";

/**
 * Reads each file again through `getFile`, never trusting a name from the URL or storage.
 * With `dropMissing` the ids that no longer resolve are left out; otherwise any failure
 * rejects the whole batch, so the sample bundle is never shown in part.
 */
function useServerFiles(wsId: string, ids: string[], dropMissing: boolean) {
  return useQuery({
    queryKey: resolvedFilesKey(wsId, ids),
    queryFn: async ({ signal }) => {
      const reads = ids.map((id) => getFile(wsId, id, signal));
      if (!dropMissing) return Promise.all(reads);
      const results = await Promise.allSettled(reads);
      return results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
    },
    enabled: ids.length > 0,
    retry: false,
    gcTime: 0,
  });
}

/** Picks up what the wizard starts with: the saved run, the sample files, or nothing. */
function NewRunEntry({ wsId }: { wsId: string }) {
  const t = useTranslations("upload");
  const params = useSearchParams();
  // Decided once: `step` in the URL means a wizard was under way; the bare page starts over.
  const [{ saved, ids }] = useState(() => {
    const saved = params.has("step") ? readWizardState(wsId) : null;
    const ids =
      saved?.fileIds ?? parseSampleFileIds(params.get("sampleFileIds"));
    return { saved, ids };
  });
  const files = useServerFiles(wsId, ids, saved !== null);

  if (ids.length > 0 && files.isPending) {
    return (
      <>
        <h1 className="text-xl font-semibold text-ink">{t("heading")}</h1>
        <Skeleton variant="card" aria-label={t("heading")} />
      </>
    );
  }
  const lostFiles = files.data?.length !== ids.length;
  return (
    <NewRunWizard
      wsId={wsId}
      initialFiles={files.data}
      saved={saved && lostFiles ? { ...saved, draftId: null } : saved}
    />
  );
}

export function NewRunPage() {
  const t = useTranslations("upload");
  const viewer = useTranslations("viewer");
  const { data: me } = useMe();
  const wsId = me?.memberships[0]?.id;
  const canStart = useCan("runs.create", wsId);
  // A wizard under way is saved in this tab, which the server cannot see.
  const resumes = useSearchParams().has("step");
  const mounted = useMounted();

  if (!canStart) {
    return (
      <EmptyState
        headingLevel="h1"
        title={viewer("newRunTitle")}
        description={viewer("newRunBody")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {wsId && (mounted || !resumes) ? (
        <NewRunEntry wsId={wsId} />
      ) : (
        <>
          <h1 className="text-xl font-semibold text-ink">{t("heading")}</h1>
          <Skeleton variant="card" aria-label={t("heading")} />
        </>
      )}
    </div>
  );
}
