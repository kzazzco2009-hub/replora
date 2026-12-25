import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  QueryObserverPendingResult,
  UseQueryResult,
} from "@tanstack/react-query";
import { useContext } from "react";
import { useMounted } from "../use-mounted";
import { getApiClient } from "./client";
import { meQueryKey } from "./me-key";
import { ServerMe } from "./server-me";
import type { components } from "./schema";

export type Me = components["schemas"]["Me"];
export type UpdateMeRequest = components["schemas"]["UpdateMeRequest"];

export { meQueryKey };

/**
 * The current user and their workspace memberships (GET /auth/me).
 * client.ts's errorMiddleware throws ApiError on any non-2xx response
 * before this resolves, so `data` should always be defined here; the
 * explicit check below keeps that an assertion the type checker can see,
 * rather than a silent `!`.
 *
 * When the server could not read `me` (`ServerMe`), the cache can still hold it
 * when a page hydrates (the shell fetches it first), so `isPending` stays true
 * until mounted. That keeps the first client render equal to the server's;
 * client navigations never hydrate, so they are not delayed.
 */
export function useMe(): UseQueryResult<Me> {
  const query = useQuery({
    queryKey: meQueryKey,
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET("/api/v1/auth/me", { signal });
      if (data === undefined) {
        throw new Error("GET /auth/me resolved with no data and no error");
      }
      return data;
    },
  });
  const mounted = useMounted();
  const serverMe = useContext(ServerMe);
  if (mounted || serverMe) return query;
  return {
    ...query,
    status: "pending",
    data: undefined,
    isPending: true,
    isSuccess: false,
    isError: false,
    error: null,
  } as QueryObserverPendingResult<Me>;
}

export async function updateMe(body: UpdateMeRequest) {
  const { data } = await getApiClient().PATCH("/api/v1/auth/me", { body });
  if (!data) throw new Error("Missing updated user response");
  return data;
}

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateMe,
    onSuccess: async (user) => {
      await client.cancelQueries({ queryKey: meQueryKey });
      client.setQueryData<Me>(meQueryKey, (me) =>
        me?.id === user.id ? { ...me, ...user } : me,
      );
    },
  });
}
