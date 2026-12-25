import {
  Prefetched,
  serverWorkspaceId,
} from "@/components/providers/prefetched";
import { runQueries } from "../run-queries";
import { RunReviewPage } from "./run-review-page";

export default async function Page({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const wsId = await serverWorkspaceId();
  return (
    <Prefetched queries={runQueries(wsId, runId, ["operations"])}>
      <RunReviewPage />
    </Prefetched>
  );
}
