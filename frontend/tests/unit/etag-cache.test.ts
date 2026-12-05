import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getApiClient } from "../../src/lib/api/client";
import { clearEtagCache, etagFetch } from "../../src/lib/api/etag-cache";
import { server } from "../msw/server";

const client = getApiClient();
const ME = "/api/v1/auth/me";
const BODY = { id: "u1" };
const UNAUTHENTICATED = {
  type: "about:blank",
  title: "Unauthorized",
  status: 401,
  code: "UNAUTHENTICATED",
};

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  clearEtagCache();
});

/** GET /auth/me answering 200 + ETag, or 304 on a matching If-None-Match. */
function serveMe(etag: string | null, seen: Array<string | null> = []) {
  server.use(
    http.get(ME, ({ request }) => {
      const sent = request.headers.get("If-None-Match");
      seen.push(sent);
      if (etag && sent === etag) return new HttpResponse(null, { status: 304 });
      return HttpResponse.json(BODY, etag ? { headers: { ETag: etag } } : {});
    }),
  );
  return seen;
}

describe("etagFetch", () => {
  it("stores a 200 with an ETag, and sends If-None-Match on the next GET", async () => {
    const seen = serveMe('"v1"');
    await client.GET(ME);
    await client.GET(ME);
    expect(seen).toEqual([null, '"v1"']);
  });

  it("returns the cached body as a normal 200 on a 304", async () => {
    serveMe('"v1"');
    await client.GET(ME);
    const { data, response, error } = await client.GET(ME);
    expect(response.status).toBe(200);
    expect(error).toBeUndefined();
    expect(data).toEqual(BODY);
  });

  it("takes the new body and ETag when the server's 200 replaces it", async () => {
    const seen: Array<string | null> = [];
    let etag = '"v1"';
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        return HttpResponse.json({ id: etag }, { headers: { ETag: etag } });
      }),
    );
    await client.GET(ME);
    etag = '"v2"';
    const second = await client.GET(ME);
    await client.GET(ME);
    expect(second.data).toEqual({ id: '"v2"' });
    expect(seen).toEqual([null, '"v1"', '"v2"']);
  });

  it("caches nothing when the response has no ETag", async () => {
    const seen = serveMe(null);
    await client.GET(ME);
    const { data } = await client.GET(ME);
    expect(seen).toEqual([null, null]);
    expect(data).toEqual(BODY);
  });

  it("never reads or caches a 200 with an ETag that is not JSON", async () => {
    const seen: Array<string | null> = [];
    const bytes = new Uint8Array([1, 2, 3, 255]);
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        return new HttpResponse(bytes, {
          headers: {
            ETag: '"bin"',
            "Content-Type": "application/octet-stream",
          },
        });
      }),
    );
    const first = await client.GET(ME, { parseAs: "arrayBuffer" });
    const second = await client.GET(ME, { parseAs: "arrayBuffer" });
    expect(seen).toEqual([null, null]);
    expect(new Uint8Array(first.data as ArrayBuffer)).toEqual(bytes);
    expect(new Uint8Array(second.data as ArrayBuffer)).toEqual(bytes);
  });

  it("does not touch the body of a non-JSON response", async () => {
    const response = new Response(new Uint8Array([1, 2]), {
      headers: { ETag: '"bin"', "Content-Type": "application/octet-stream" },
    });
    const clone = vi.spyOn(response, "clone");
    const result = await etagFetch(
      new Request("http://x.test/f"),
      async () => response,
    );
    expect(clone).not.toHaveBeenCalled();
    expect(result).toBe(response);
    expect(response.bodyUsed).toBe(false);
  });

  it("caches nothing when a 200 with an ETag has no Content-Type", async () => {
    const seen: Array<string | null> = [];
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        const response = new HttpResponse(null, { headers: { ETag: '"x"' } });
        response.headers.delete("Content-Type");
        return response;
      }),
    );
    await client.GET(ME, { parseAs: "text" });
    await client.GET(ME, { parseAs: "text" });
    expect(seen).toEqual([null, null]);
  });

  it("caches a +json type (with a charset) but not a problem+json error", async () => {
    const seen: Array<string | null> = [];
    let status = 200;
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        const type =
          status === 200
            ? "application/vnd.api+json; charset=utf-8"
            : "application/problem+json";
        const body =
          status === 200
            ? BODY
            : { ...UNAUTHENTICATED, status, code: "INTERNAL_ERROR" };
        return new HttpResponse(JSON.stringify(body), {
          status,
          headers: { ETag: '"j"', "Content-Type": type },
        });
      }),
    );
    await client.GET(ME);
    await client.GET(ME);
    expect(seen).toEqual([null, '"j"']);
    clearEtagCache();
    status = 500;
    await client.GET(ME).catch(() => undefined);
    await client.GET(ME).catch(() => undefined);
    expect(seen.slice(2)).toEqual([null, null]);
  });

  it("does not cache error responses", async () => {
    const seen: Array<string | null> = [];
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        return HttpResponse.json(
          { ...UNAUTHENTICATED, status: 500, code: "INTERNAL_ERROR" },
          { status: 500, headers: { ETag: '"err"' } },
        );
      }),
    );
    await client.GET(ME).catch(() => undefined);
    await client.GET(ME).catch(() => undefined);
    expect(seen).toEqual([null, null]);
  });

  it("clears the cache after a successful mutation", async () => {
    const seen = serveMe('"v1"');
    server.use(
      http.patch(ME, ({ request }) => {
        seen.push(`PATCH:${request.headers.get("If-None-Match")}`);
        return HttpResponse.json(BODY);
      }),
    );
    await client.GET(ME);
    await client.PATCH(ME, { body: {} });
    await client.GET(ME);
    expect(seen).toEqual([null, "PATCH:null", null]);
  });

  it("keeps the cache when a mutation fails", async () => {
    const seen = serveMe('"v1"');
    server.use(
      http.patch(ME, () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "x",
            status: 422,
            code: "VALIDATION_ERROR",
          },
          { status: 422 },
        ),
      ),
    );
    await client.GET(ME);
    await client.PATCH(ME, { body: {} }).catch(() => undefined);
    await client.GET(ME);
    expect(seen).toEqual([null, '"v1"']);
  });

  it("clears the cache on logout", async () => {
    const seen = serveMe('"v1"');
    server.use(
      http.post(
        "/api/v1/auth/logout",
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    await client.GET(ME);
    await client.POST("/api/v1/auth/logout");
    await client.GET(ME);
    expect(seen).toEqual([null, null]);
  });

  it("still refreshes and retries once on a 401, then caches the retried 200", async () => {
    const seen: Array<string | null> = [];
    let refreshCalls = 0;
    server.use(
      http.get(
        ME,
        ({ request }) => {
          seen.push(request.headers.get("If-None-Match"));
          return HttpResponse.json(UNAUTHENTICATED, { status: 401 });
        },
        { once: true },
      ),
      http.get(ME, ({ request }) => {
        const sent = request.headers.get("If-None-Match");
        seen.push(sent);
        if (sent === '"v1"') return new HttpResponse(null, { status: 304 });
        return HttpResponse.json(BODY, { headers: { ETag: '"v1"' } });
      }),
      http.post("/api/v1/auth/refresh", () => {
        refreshCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const first = await client.GET(ME);
    const second = await client.GET(ME);
    expect(first.data).toEqual(BODY);
    expect(second.data).toEqual(BODY);
    expect(refreshCalls).toBe(1);
    expect(seen).toEqual([null, null, '"v1"']);
  });

  it("clears the cache when the session ends (refresh answers 401)", async () => {
    const seen: Array<string | null> = [];
    let expired = false;
    server.use(
      http.get(ME, ({ request }) => {
        seen.push(request.headers.get("If-None-Match"));
        if (expired) return HttpResponse.json(UNAUTHENTICATED, { status: 401 });
        return HttpResponse.json(BODY, { headers: { ETag: '"v1"' } });
      }),
      http.post("/api/v1/auth/refresh", () =>
        HttpResponse.json(UNAUTHENTICATED, { status: 401 }),
      ),
    );
    await client.GET(ME);
    expired = true;
    await client.GET(ME).catch(() => undefined);
    expired = false;
    await client.GET(ME);
    expect(seen).toEqual([null, '"v1"', null]);
  });
});
