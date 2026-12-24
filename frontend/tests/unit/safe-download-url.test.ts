import { describe, expect, it } from "vitest";
import { isSafeDownloadUrl } from "../../src/lib/safe-download-url";

describe("isSafeDownloadUrl", () => {
  it.each([
    "/api/runs/1/outputs/2/download",
    "/api/files/1?download=1",
    "https://storage.example.com/signed/file.csv?token=abc",
    "http://localhost:3000/file.csv",
    "HTTPS://storage.example.com/file.csv",
  ])("accepts %s", (url) => {
    expect(isSafeDownloadUrl(url)).toBe(true);
  });

  it.each([
    ["a javascript: URL", "javascript:alert(1)"],
    ["a data: URL", "data:text/html,<script>alert(1)</script>"],
    ["a protocol-relative URL", "//evil.example.com/file.csv"],
    ["a backslash path", "/api\\..\\evil"],
    ["a backslash after the host", "https://example.com\\@evil.example.com"],
    ["a space", "/api/runs/1 /download"],
    ["a newline", "https://example.com/a\nb"],
    ["a path outside /api/", "/settings/data"],
    ["a relative path", "api/runs/1"],
    ["an ftp: URL", "ftp://example.com/file.csv"],
    ["an empty string", ""],
  ])("rejects %s", (_name, url) => {
    expect(isSafeDownloadUrl(url)).toBe(false);
  });
});
