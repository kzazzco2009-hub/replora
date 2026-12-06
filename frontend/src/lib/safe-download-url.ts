/** A same-origin `/api/` path or an http(s) URL, with no spaces or backslashes. */
export function isSafeDownloadUrl(url: string) {
  const localPath = url.startsWith("/api/");
  if ((!localPath && !/^https?:\/\//i.test(url)) || /[\\\s]/u.test(url))
    return false;
  try {
    const parsed = new URL(url, window.location.origin);
    return localPath
      ? parsed.origin === window.location.origin
      : parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
