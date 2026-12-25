import { cookies, headers } from "next/headers";
import { cache } from "react";

/**
 * NFR-5: reads the API as the visitor while the page renders, so its text is in the first HTML.
 * GET only, with the access cookie alone. Anything but a good answer (an expired session, a slow
 * or failing API) gives `undefined`, and the browser then loads the data as usual.
 * One read per path and request, and only for a full page load: moving inside the app must not wait
 * for it, and the browser has its own cache.
 */
export const serverGet = cache(async (path: string): Promise<unknown> => {
  const origin = process.env.BACKEND_ORIGIN;
  const access = (await cookies()).get("replora_access");
  const pageLoad = (await headers()).get("sec-fetch-dest") === "document";
  if (!origin || !access || !pageLoad) return undefined;
  try {
    const response = await fetch(`${origin}/api/v1${path}`, {
      headers: { cookie: `replora_access=${access.value}` },
      cache: "no-store",
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
});
