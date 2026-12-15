/**
 * Fails when the production build ships something it must not (S-01, S-74, S-84).
 * Run after `pnpm build`: `pnpm check:build`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const MARKERS: [string, RegExp][] = [
  ["source map reference", /[#@] sourceMappingURL=/],
  ["API key", /\bsk-[A-Za-z0-9_-]{16,}/],
  ["service-role key", /service_role|SUPABASE_SERVICE|\bsb_secret_/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "server secret name",
    /OPENROUTER_API_KEY|JWT_SECRET|MFA_KEY|RESEND_API_KEY|SMTP_PASSWORD|DATABASE_URL|SUPABASE_SECRET_KEY|WORKER_SECRET|CRON_SECRET/,
  ],
  [
    "local URL",
    /(https?|wss?):\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/,
  ],
  ["mock handlers", /mockServiceWorker|\[MSW\]/],
  ["React development build", /Download the React DevTools/],
];

type Env = Record<string, string | undefined>;

const TEXT_FILE = /\.(js|mjs|css|html|rsc|body|json|txt|svg|xml|webmanifest)$/;

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/** Server-only variables whose values must never reach the browser. */
function secrets(env: Env): [string, string][] {
  return Object.entries(env).flatMap(([name, value]) =>
    !name.startsWith("NEXT_PUBLIC_") &&
    /KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|BACKEND_ORIGIN/.test(name) &&
    value &&
    value.length >= 8
      ? [[name, value]]
      : [],
  );
}

/**
 * What is wrong with the build in `root`, one line per problem. It reads what a
 * browser can get: static assets, `public/` and prerendered pages. Values are
 * never printed.
 */
export function checkBuild(root: string, env: Env): string[] {
  const assets = files(path.join(root, ".next", "static"));
  if (!assets.some((file) => file.endsWith(".js"))) {
    return ["no build found: run `pnpm build` first"];
  }
  const prerendered = files(path.join(root, ".next", "server", "app")).filter(
    (file) => /\.(html|rsc|body)$/.test(file),
  );
  const shipped = [
    ...assets,
    ...prerendered,
    ...files(path.join(root, "public")),
  ];
  const values = secrets(env);

  return shipped.flatMap((file) => {
    const name = path.relative(root, file).split(path.sep).join("/");
    if (file.endsWith(".map")) return [`${name}: source map`];
    if (!TEXT_FILE.test(file)) return [];
    const text = readFileSync(file, "utf8");
    return [
      ...MARKERS.filter(([, pattern]) => pattern.test(text)).map(
        ([label]) => `${name}: ${label}`,
      ),
      ...values
        .filter(([, value]) => text.includes(value))
        .map(([variable]) => `${name}: value of ${variable}`),
    ];
  });
}

if (import.meta.main) {
  const problems = checkBuild(
    path.resolve(import.meta.dirname, ".."),
    process.env,
  );
  if (problems.length) {
    console.error(`Build output check failed:\n${problems.join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log("Build output check passed.");
  }
}
