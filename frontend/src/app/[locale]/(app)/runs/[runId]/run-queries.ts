import type { Prefetch } from "@/components/providers/prefetched";
import { isUuid } from "@/lib/api/files";
import { runQueryKey } from "@/lib/api/runs";

/**
 * What a run's pages read first: the run alone. A second read would hold the page back, and its
 * main text would then arrive after the skeleton. The id comes from the URL, so only a UUID goes
 * into the path.
 */
export function runQueries(
  wsId: string | undefined,
  runId: string,
): Prefetch[] {
  if (!wsId || !isUuid(runId)) return [];
  return [[runQueryKey(wsId, runId), `/workspaces/${wsId}/runs/${runId}`]];
}
