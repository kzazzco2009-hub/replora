import {
  Prefetched,
  serverWorkspaceId,
} from "@/components/providers/prefetched";
import { HomePage } from "./home-page";
import {
  homeRunsKey,
  homeWorkflowsKey,
  limit,
  workflowLimit,
} from "./home-queries";

export default async function Page() {
  const wsId = await serverWorkspaceId();
  const base = `/workspaces/${wsId}`;
  return (
    <Prefetched
      queries={
        wsId
          ? [
              [homeRunsKey(wsId), `${base}/runs?limit=${limit}`],
              [
                homeWorkflowsKey(wsId),
                `${base}/workflows?limit=${workflowLimit}`,
              ],
            ]
          : []
      }
    >
      <HomePage />
    </Prefetched>
  );
}
