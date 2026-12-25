import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import { isApiError } from "./problem";
import type { components } from "./schema";

type RunLocation = { wsId: string; runId: string };
export type Scan = components["schemas"]["Scan"];
export type ScanPage = components["schemas"]["ScanPage"];

const scan = "/api/v1/workspaces/{ws_id}/runs/{run_id}/scan";

export function useScan({ wsId, runId }: RunLocation) {
  return useQuery({
    queryKey: ["scan", wsId, runId],
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(scan, {
        params: { path: { ws_id: wsId, run_id: runId } },
        signal,
      });
      if (!data) throw new Error("scan_get resolved with no data and no error");
      return data;
    },
  });
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * The page's image as a `data:` URL, or null when it is gone. It goes through the API client, not
 * an `<img src>`, so an expired session is refreshed and a deleted file is told from a lost request.
 */
export function useScanImage({ wsId, runId }: RunLocation, page: number) {
  return useQuery({
    queryKey: ["scan-image", wsId, runId, page],
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      try {
        const { data } = await getApiClient().GET(
          `${scan}/pages/{page}/image`,
          {
            params: { path: { ws_id: wsId, run_id: runId, page } },
            parseAs: "blob",
            signal,
          },
        );
        return await dataUrl(data as Blob);
      } catch (error) {
        if (isApiError(error) && error.problem.status === 404) return null;
        throw error;
      }
    },
  });
}
