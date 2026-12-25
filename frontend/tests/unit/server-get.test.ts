// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serverGet } from "../../src/lib/api/server";

const jar = vi.hoisted(() => new Map<string, string>());
const requestHeaders = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
  }),
  headers: async () => requestHeaders,
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("BACKEND_ORIGIN", "https://api.example.test");
  vi.stubGlobal("fetch", fetchMock);
  requestHeaders.set("sec-fetch-dest", "document");
  jar.set("replora_access", "a");
  jar.set("replora_refresh", "r");
  jar.set("replora_csrf", "c");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  jar.clear();
});

describe("serverGet (NFR-5: the data for the first HTML)", () => {
  it("reads the backend with the access cookie and nothing else, uncached", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: "me" }));

    expect(await serverGet("/auth/me")).toEqual({ id: "me" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/api/v1/auth/me");
    expect(init?.headers).toEqual({ cookie: "replora_access=a" });
    expect(init?.cache).toBe("no-store");
  });

  it("asks for nothing without an access cookie or a backend", async () => {
    jar.delete("replora_access");
    expect(await serverGet("/auth/me")).toBeUndefined();
    jar.set("replora_access", "a");
    vi.stubEnv("BACKEND_ORIGIN", "");
    expect(await serverGet("/auth/me")).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for nothing when moving inside the app", async () => {
    requestHeaders.set("sec-fetch-dest", "empty");
    expect(await serverGet("/auth/me")).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves the read to the browser when the answer is an error or never comes", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 401 }));
    expect(await serverGet("/auth/me")).toBeUndefined();
    fetchMock.mockRejectedValueOnce(new DOMException("slow", "TimeoutError"));
    expect(await serverGet("/auth/me")).toBeUndefined();
  });
});
