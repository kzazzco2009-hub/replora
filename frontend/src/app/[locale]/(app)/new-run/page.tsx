import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import {
  Prefetched,
  serverWorkspaceId,
  type Prefetch,
} from "@/components/providers/prefetched";
import { templatesQueryKey } from "@/lib/api/drafts";
import { parseSampleFileIds, resolvedFilesKey } from "@/lib/api/files";
import { serverGet } from "@/lib/api/server";
import { limitsQueryKey } from "@/lib/api/upload";
import { NewRunPage } from "./new-run-page";

const limits: Prefetch = [limitsQueryKey, "/limits"];
const templates: Prefetch = [templatesQueryKey, "/templates"];

/** The sample files' query holds all of them or nothing, as in the browser. */
async function sampleFiles(wsId: string, ids: string[]) {
  const client = new QueryClient();
  const files = await Promise.all(
    ids.map((id) => serverGet(`/workspaces/${wsId}/files/${id}`)),
  );
  if (!files.includes(undefined))
    client.setQueryData(resolvedFilesKey(wsId, ids), files);
  return dehydrate(client);
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sampleFileIds, step } = await searchParams;
  const wsId = await serverWorkspaceId();
  const ids =
    typeof sampleFileIds === "string" && step === undefined
      ? parseSampleFileIds(sampleFileIds)
      : [];
  const state = wsId && ids.length ? await sampleFiles(wsId, ids) : undefined;
  return (
    <Prefetched queries={ids.length ? [limits, templates] : [limits]}>
      <HydrationBoundary state={state}>
        <NewRunPage />
      </HydrationBoundary>
    </Prefetched>
  );
}
