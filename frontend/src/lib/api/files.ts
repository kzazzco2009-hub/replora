import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components, operations } from "./schema";
import type { UploadedFile } from "./upload";

type FilesQuery = NonNullable<operations["files_list"]["parameters"]["query"]>;
type ListFilesParams = FilesQuery & { workspaceId: string };
type FilePage = components["schemas"]["FilePage"];

export async function listFiles(
  { workspaceId, cursor, limit, type }: ListFilesParams,
  signal?: AbortSignal,
): Promise<FilePage> {
  const { data } = await getApiClient().GET(
    "/api/v1/workspaces/{ws_id}/files",
    {
      params: {
        path: { ws_id: workspaceId },
        query: { cursor, limit, type },
      },
      signal,
    },
  );
  if (!data) throw new Error("Missing files list response");
  return data;
}

export function useFiles(workspaceId: string, type?: FilesQuery["type"]) {
  return useInfiniteQuery({
    queryKey: ["files", workspaceId, type],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam: cursor, signal }) =>
      listFiles({ workspaceId, cursor, type }, signal),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

export async function getFile(
  workspaceId: string,
  fileId: string,
  signal?: AbortSignal,
): Promise<UploadedFile> {
  const { data } = await getApiClient().GET(
    "/api/v1/workspaces/{ws_id}/files/{file_id}",
    { params: { path: { ws_id: workspaceId, file_id: fileId } }, signal },
  );
  if (!data) throw new Error("Missing file response");
  return data;
}

/** The files a wizard starts with, read again by id. */
export const resolvedFilesKey = (wsId: string, ids: string[]) =>
  ["files", "resolve", wsId, ids] as const;

/** `DELETE /files/{id}`; the lists are re-read before the caller hears of it. */
export function useDeleteFile(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (fileId: string) => {
      await getApiClient().DELETE(
        "/api/v1/workspaces/{ws_id}/files/{file_id}",
        { params: { path: { ws_id: workspaceId, file_id: fileId } } },
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["files", workspaceId] }),
  });
}

/** The onboarding bundle (P10.9) is exactly orders + payments. */
export const SAMPLE_FILE_COUNT = 2;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (id: string) => UUID_PATTERN.test(id);

/**
 * Parses `?sampleFileIds=a,b`: keeps only well-formed UUIDs, in order,
 * capped at `SAMPLE_FILE_COUNT`. Names are never taken from the URL; the
 * caller resolves each id through `getFile`.
 */
export function parseSampleFileIds(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(isUuid)
    .slice(0, SAMPLE_FILE_COUNT);
}

/** `POST /files/samples`: copies the bundled onboarding sample files into the workspace (already `ready`). */
export async function createSampleFiles(
  workspaceId: string,
): Promise<UploadedFile[]> {
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/files/samples",
    { params: { path: { ws_id: workspaceId } } },
  );
  if (!data) throw new Error("Missing sample files response");
  return data;
}

export function useCreateSampleFiles(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => createSampleFiles(workspaceId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["files", workspaceId],
      });
    },
  });
}
