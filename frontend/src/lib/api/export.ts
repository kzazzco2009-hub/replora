import { useMutation, useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components } from "./schema";

export type ExportStatus = components["schemas"]["ExportStatus"];

const POLL_MS = 2000;

export async function startExport(): Promise<string> {
  const { data } = await getApiClient().POST("/api/v1/auth/me/export");
  if (!data) throw new Error("Missing export response");
  return data.export_id;
}

export function useStartExport() {
  return useMutation({ mutationFn: startExport });
}

/** Polls `GET /auth/me/export/{id}` every 2 s until it is no longer pending. */
export function useExportStatus(exportId: string | undefined) {
  return useQuery({
    queryKey: ["export", exportId],
    enabled: exportId !== undefined,
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(
        "/api/v1/auth/me/export/{export_id}",
        {
          params: { path: { export_id: exportId! } },
          cache: "no-store",
          signal,
        },
      );
      if (!data) throw new Error("Missing export status response");
      return data;
    },
    refetchInterval: (query) =>
      query.state.data?.status === "pending" ? POLL_MS : false,
  });
}
