import { spawn } from "node:child_process";
import { createServer, request } from "node:http";

/**
 * `next start` has no `/api` rewrite (production uses the host's, P19.1), so the e2e
 * suite reaches a production build through this: `/api` to the backend, the rest to Next.
 */
const next = spawn("pnpm", ["exec", "next", "start", "--port", "3001"], {
  stdio: "inherit",
});
process.on("exit", () => next.kill());

createServer((incoming, outgoing) => {
  const forward = request(
    {
      port: incoming.url?.startsWith("/api/") ? 8000 : 3001,
      path: incoming.url,
      method: incoming.method,
      headers: incoming.headers,
    },
    (response) => {
      outgoing.writeHead(response.statusCode!, response.headers);
      response.pipe(outgoing);
    },
  );
  forward.on("error", () => outgoing.writeHead(502).end());
  incoming.pipe(forward);
}).listen(3000);
