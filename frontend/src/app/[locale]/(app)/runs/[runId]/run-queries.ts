import type { Prefetch } from "@/components/providers/prefetched";
import { isUuid } from "@/lib/api/files";
import { outputsQueryKey } from "@/lib/api/results";
import { operationsQueryKey, runQueryKey } from "@/lib/api/runs";

/** What a run's pages read first. The id comes from the URL, so only a UUID goes into a path. */
export function runQueries(
  wsId: string | undefined,
  runId: string,
  more: ("operations" | "outputs")[],
): Prefetch[] {
  if (!wsId || !isUuid(runId)) return [];
  const run = `/workspaces/${wsId}/runs/${runId}`;
  const extra: Record<(typeof more)[number], Prefetch> = {
    operations: [operationsQueryKey, "/operations"],
    outputs: [outputsQueryKey({ wsId, runId }), `${run}/outputs`],
  };
  return [[runQueryKey(wsId, runId), run], ...more.map((name) => extra[name])];
}
