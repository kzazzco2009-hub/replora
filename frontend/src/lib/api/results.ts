import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getApiClient } from "./client";
import { mapProblem } from "./error-messages";
import { isApiError } from "./problem";
import type { components, operations } from "./schema";

type RunLocation = { wsId: string; runId: string };
export type OutputLocation = RunLocation & { artifactId: string };
export type OutputArtifact = components["schemas"]["OutputArtifact"];
export type Lineage = components["schemas"]["Lineage"];
type Preview = components["schemas"]["Preview"];
export type PreviewPage = Omit<Preview, "rows"> & {
  rows: (Omit<Preview["rows"][number], "status"> & { status: string | null })[];
};
type ContractPreviewParams = NonNullable<
  operations["outputs_preview"]["parameters"]["query"]
>;
export const resultStatuses = [
  "matched",
  "value_diff",
  "missing_left",
  "missing_right",
] as const satisfies readonly NonNullable<ContractPreviewParams["status"]>[];
export const previewStatuses = [...resultStatuses, "duplicate_key"] as const;
export type ResultStatus = (typeof previewStatuses)[number];
export type PreviewParams = Omit<ContractPreviewParams, "status"> & {
  status?: ResultStatus | null;
};

export function isResultStatus(status: string | null): status is ResultStatus {
  return previewStatuses.some((known) => known === status);
}

/** `RunCounts` has no `duplicate_key` field (contract gap): the run-level
 * summary only ever has these four keys, unlike the per-row `resultStatuses`. */
type RunCounts = components["schemas"]["RunCounts"];
export const runCountStatuses = [
  "matched",
  "value_diff",
  "missing_left",
  "missing_right",
] as const satisfies readonly (keyof RunCounts)[];

/**
 * Only CSV outputs have a preview (the API answers 422 for any other format).
 * `row_count` is not required: the API leaves it null, meaning "unknown".
 */
export function isTabular(output: OutputArtifact) {
  return (
    ["TabularArtifact", "ComparisonReport", "OutputFile"].includes(
      output.type,
    ) && output.format.toLowerCase() === "csv"
  );
}

const outputs = "/api/v1/workspaces/{ws_id}/runs/{run_id}/outputs";
const output = `${outputs}/{artifact_id}` as const;
function runPath({ wsId, runId }: RunLocation) {
  return { ws_id: wsId, run_id: runId };
}

export function outputPath(location: OutputLocation) {
  return { ...runPath(location), artifact_id: location.artifactId };
}

const outputsKey = (location: RunLocation) => ["outputs", location] as const;

export function useOutputs(location: RunLocation, enabled = true) {
  return useQuery({
    queryKey: outputsKey(location),
    enabled,
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(outputs, {
        params: { path: runPath(location) },
        signal,
      });
      if (!Array.isArray(data)) throw new Error("Unexpected outputs response");
      return data;
    },
  });
}

/**
 * Asks for the outputs beside the run, not after it. The API lists whatever a run has made so
 * far, so the list of an unfinished run is dropped instead of being kept for a later visit.
 */
export function useEarlyOutputs(
  { wsId, runId }: RunLocation,
  unfinished: boolean,
) {
  const client = useQueryClient();
  useOutputs({ wsId, runId }, !unfinished);
  useEffect(() => {
    if (unfinished)
      client.removeQueries({ queryKey: outputsKey({ wsId, runId }) });
  }, [client, unfinished, wsId, runId]);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPreview(value: unknown): value is PreviewPage {
  if (
    !record(value) ||
    !count(value.total) ||
    !count(value.offset) ||
    !Array.isArray(value.columns) ||
    !Array.isArray(value.rows)
  )
    return false;
  const width = value.columns.length;
  return (
    value.columns.every(
      (column: unknown) =>
        record(column) &&
        typeof column.name === "string" &&
        typeof column.nullable === "boolean" &&
        ["string", "decimal", "integer", "date", "boolean"].some(
          (type) => column.type === type,
        ),
    ) &&
    value.rows.every(
      (row: unknown) =>
        record(row) &&
        count(row.row) &&
        (row.status === null || typeof row.status === "string") &&
        Array.isArray(row.cells) &&
        row.cells.length === width &&
        row.cells.every(
          (cell: unknown) =>
            cell === null ||
            typeof cell === "string" ||
            typeof cell === "boolean" ||
            (typeof cell === "number" && Number.isFinite(cell)),
        ),
    )
  );
}

export function useOutputPreview(
  location: OutputLocation,
  params: PreviewParams,
) {
  return useQuery({
    queryKey: ["output-preview", location, params],
    queryFn: async ({ signal }) => {
      try {
        const { data } = await getApiClient().GET(`${output}/preview`, {
          params: {
            path: outputPath(location),
            // The generated query type has yet to include duplicate_key.
            query: params as ContractPreviewParams,
          },
          signal,
        });
        return isPreview(data) ? data : null;
      } catch (error) {
        if (isApiError(error) && [409, 422, 501].includes(error.problem.status))
          return null;
        throw error;
      }
    },
  });
}

export function useRowLineage(location: OutputLocation, row: number | null) {
  return useQuery({
    queryKey: ["row-lineage", location, row],
    enabled: row !== null,
    queryFn: async ({ signal }) => {
      if (row === null) throw new Error("Missing output row");
      const { data } = await getApiClient().GET(
        `${output}/rows/{row}/lineage`,
        {
          params: { path: { ...outputPath(location), row } },
          signal,
        },
      );
      if (
        !data ||
        !Array.isArray(data.sources) ||
        !Array.isArray(data.operations)
      )
        throw new Error("Unexpected lineage response");
      return data;
    },
  });
}

export function resultsErrorKey(error: unknown) {
  if (!isApiError(error)) return "results.requestFailed";
  return error.problem.status === 429
    ? "errors.problem.RATE_LIMITED"
    : mapProblem(error.problem).messageKey;
}

/** Outputs are kept for 90 days. */
export const OUTPUT_RETENTION_DAYS = 90;

/** True once the run is past the retention window, counted from `finished_at` (or `created_at` while unfinished). `now` is injectable for tests. */
export function outputsPastRetention(
  run: { finished_at?: string | null; created_at: string },
  now = Date.now(),
) {
  const since = Date.parse(run.finished_at ?? run.created_at);
  return now - since > OUTPUT_RETENTION_DAYS * 86_400_000;
}
