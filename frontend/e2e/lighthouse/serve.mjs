/**
 * `next start` behind a small proxy. The app only rewrites `/api` in development (production
 * does it on Vercel, P19.1), so this puts the backend on the same origin for the audit.
 */
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";

const next = spawn("pnpm", ["exec", "next", "start", "-p", "3001"], {
  stdio: "inherit",
});
next.on("exit", (code) => process.exit(code ?? 1));

createServer((req, res) => {
  const port = req.url.startsWith("/api/") ? 8000 : 3001;
  const options = { port, path: req.url, method: req.method };
  const upstream = request({ ...options, headers: req.headers }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
}).listen(3000);
