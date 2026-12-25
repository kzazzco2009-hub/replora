import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type { ReactNode } from "react";
import { meQueryKey } from "@/lib/api/me-key";
import { serverGet } from "@/lib/api/server";
import type { Me } from "@/lib/api/use-me";

/** A query's key and the API path (after `/api/v1`) its data comes from. */
export type Prefetch = [key: QueryKey, path: string];

/** Hands the client the queries the server could read; the others load in the browser. */
export async function Prefetched({
  queries,
  children,
}: {
  queries: Prefetch[];
  children: ReactNode;
}) {
  const client = new QueryClient();
  await Promise.all(
    queries.map(async ([key, path]) => {
      const data = await serverGet(path);
      if (data !== undefined) client.setQueryData(key, data);
    }),
  );
  return (
    <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>
  );
}

export const meQuery: Prefetch = [meQueryKey, "/auth/me"];

/** The workspace the pages show, or `undefined` when the server could not read it. */
export async function serverWorkspaceId() {
  const me = (await serverGet(meQuery[1])) as Me | undefined;
  return me?.memberships[0]?.id;
}
