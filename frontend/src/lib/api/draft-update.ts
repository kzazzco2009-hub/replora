import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { Draft } from "./drafts";
import type { components } from "./schema";

export interface VersionedDraft {
  draft: Draft;
  /** Sent back as `If-Match` on the next PATCH. */
  etag: string | null;
}

const path = "/api/v1/workspaces/{ws_id}/drafts/{draft_id}";

function versioned(data: Draft | undefined, response: Response) {
  if (!data) throw new Error("Missing draft response");
  return { draft: data, etag: response.headers.get("ETag") };
}

/** Not `drafts.ts`'s key: that one caches a plain `Draft`, this one a `VersionedDraft`. */
export const versionedDraftQueryKey = (
  wsId: string | undefined,
  draftId: string,
) => ["draft-version", wsId, draftId] as const;

/**
 * A draft with its `ETag`. Never refetched in the background: that would adopt
 * another tab's version and overwrite it without a 412.
 */
export function useVersionedDraft(wsId: string | undefined, draftId: string) {
  return useQuery({
    queryKey: versionedDraftQueryKey(wsId, draftId),
    queryFn: async ({ signal }): Promise<VersionedDraft> => {
      const { data, response } = await getApiClient().GET(path, {
        params: { path: { ws_id: wsId!, draft_id: draftId } },
        signal,
      });
      return versioned(data, response);
    },
    enabled: Boolean(wsId),
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** `PATCH` replaces the whole definition; a stale `etag` answers 412. */
export async function updateDraft(
  wsId: string,
  draftId: string,
  definition: components["schemas"]["DraftUpdate"]["definition"],
  etag: string | null,
): Promise<VersionedDraft> {
  const { data, response } = await getApiClient().PATCH(path, {
    params: {
      path: { ws_id: wsId, draft_id: draftId },
      header: { "If-Match": etag },
    },
    body: { definition },
  });
  return versioned(data, response);
}
