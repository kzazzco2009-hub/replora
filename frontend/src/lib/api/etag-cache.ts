type Entry = { etag: string; body: string; contentType: string | null };

const cache = new Map<string, Entry>();
let generation = 0;

/** Drops every cached body: logout, a session that ended, any successful mutation. */
export function clearEtagCache(): void {
  cache.clear();
  generation += 1;
}

function cachedResponse({ etag, body, contentType }: Entry): Response {
  const headers = new Headers({ ETag: etag });
  if (contentType) headers.set("Content-Type", contentType);
  return new Response(body, { status: 200, headers });
}

const JSON_TYPE = /^application\/(?:[\w.-]+\+)?json\s*(?:;|$)/i;

async function store(url: string, response: Response, started: number) {
  const etag = response.headers.get("ETag");
  const contentType = response.headers.get("Content-Type");
  // Only JSON is buffered: a download or stream is never read or kept.
  if (!etag || !contentType || !JSON_TYPE.test(contentType)) {
    cache.delete(url);
    return;
  }
  const body = await response.clone().text();
  // A clear that landed while this GET was in flight means the body may predate it.
  if (started !== generation) return;
  cache.set(url, { etag, body, contentType });
}

/**
 * Conditional GET on top of `fetch`: sends `If-None-Match` for a URL it holds
 * an ETag for and turns the 304 back into the cached 200. Only 200 GET
 * responses with an ETag are kept; anything else passes through untouched,
 * so an endpoint without ETags is never cached.
 */
export async function etagFetch(
  request: Request,
  send: (request: Request) => Promise<Response>,
): Promise<Response> {
  if (request.method !== "GET") {
    const response = await send(request);
    if (response.ok) clearEtagCache();
    return response;
  }

  const started = generation;
  const entry = cache.get(request.url);
  let conditional = request;
  if (entry && !request.headers.has("If-None-Match")) {
    const headers = new Headers(request.headers);
    headers.set("If-None-Match", entry.etag);
    conditional = new Request(request, { headers });
  }

  const response = await send(conditional);
  if (response.status === 304 && entry && conditional !== request) {
    return cachedResponse(entry);
  }
  if (response.status === 200) await store(request.url, response, started);
  return response;
}
