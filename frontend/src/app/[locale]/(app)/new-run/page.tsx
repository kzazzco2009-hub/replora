"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { NewRunWizard } from "@/components/features/new-run/new-run-wizard";
import { Skeleton } from "@/components/ui/skeleton";
import { getFile, parseSampleFileIds } from "@/lib/api/files";
import { useMe } from "@/lib/api/use-me";

/**
 * Resolves the onboarding sample ids from the URL through `getFile`, never
 * trusting any name from the URL itself. Any failure (one id missing,
 * revoked, …) rejects the whole batch, so the caller falls back to the
 * normal upload step rather than showing a partial file list.
 */
function useResolvedSampleFiles(wsId: string | undefined, ids: string[]) {
  return useQuery({
    queryKey: ["files", "resolve", wsId, ids],
    queryFn: async ({ signal }) => {
      const files = await Promise.all(
        ids.map((id) => getFile(wsId!, id, signal)),
      );
      return files.map((file) => ({
        id: file.id,
        displayName: file.display_name,
      }));
    },
    enabled: Boolean(wsId) && ids.length > 0,
    retry: false,
  });
}

export default function NewRunPage() {
  const t = useTranslations("upload");
  const { data: me } = useMe();
  const wsId = me?.memberships[0]?.id;
  const sampleFileIds = parseSampleFileIds(
    useSearchParams().get("sampleFileIds"),
  );
  const resolved = useResolvedSampleFiles(wsId, sampleFileIds);
  const stillResolving = sampleFileIds.length > 0 && resolved.isPending;

  return (
    <div className="flex flex-col gap-6">
      {wsId && !stillResolving ? (
        <NewRunWizard wsId={wsId} initialFiles={resolved.data} />
      ) : (
        <>
          <h1 className="text-xl font-semibold text-ink">{t("heading")}</h1>
          <Skeleton variant="card" aria-label={t("heading")} />
        </>
      )}
    </div>
  );
}
