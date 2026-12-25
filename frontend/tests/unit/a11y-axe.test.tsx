import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ComponentType } from "react";
import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import AuthLayout from "../../src/app/[locale]/(auth)/layout";
import ForgotPasswordPage from "../../src/app/[locale]/(auth)/forgot-password/page";
import MfaPage from "../../src/app/[locale]/(auth)/mfa/page";
import ResetPasswordPage from "../../src/app/[locale]/(auth)/reset-password/page";
import SignInPage from "../../src/app/[locale]/(auth)/sign-in/page";
import SignUpPage from "../../src/app/[locale]/(auth)/sign-up/page";
import VerifyEmailPage from "../../src/app/[locale]/(auth)/verify-email/page";
import { AppShell as AppLayout } from "../../src/components/shell/app-shell";
import { HomePage } from "../../src/app/[locale]/(app)/home-page";
import FilesPage from "../../src/app/[locale]/(app)/files/page";
import { NewRunPage } from "../../src/app/[locale]/(app)/new-run/new-run-page";
import RunsPage from "../../src/app/[locale]/(app)/runs/page";
import { RunProgressPage } from "../../src/app/[locale]/(app)/runs/[runId]/run-progress-page";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { RunReviewPage as ReviewPage } from "../../src/app/[locale]/(app)/runs/[runId]/review/run-review-page";
import SettingsPage from "../../src/app/[locale]/(app)/settings/page";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import SecurityPage from "../../src/app/[locale]/(app)/settings/security/page";
import WorkflowsPage from "../../src/app/[locale]/(app)/workflows/page";
import HomeLoading from "../../src/app/[locale]/(app)/loading";
import FilesLoading from "../../src/app/[locale]/(app)/files/loading";
import NewRunLoading from "../../src/app/[locale]/(app)/new-run/loading";
import RunsLoading from "../../src/app/[locale]/(app)/runs/loading";
import RunLoading from "../../src/app/[locale]/(app)/runs/[runId]/loading";
import ResultsLoading from "../../src/app/[locale]/(app)/runs/[runId]/results/loading";
import ReviewLoading from "../../src/app/[locale]/(app)/runs/[runId]/review/loading";
import SettingsLoading from "../../src/app/[locale]/(app)/settings/loading";
import MembersLoading from "../../src/app/[locale]/(app)/settings/members/loading";
import SecurityLoading from "../../src/app/[locale]/(app)/settings/security/loading";
import WorkflowsLoading from "../../src/app/[locale]/(app)/workflows/loading";
import { ThemeProvider } from "../../src/components/theme/theme-provider";
import { seriousViolations } from "../helpers/axe";
import { sampleFiles } from "../msw/handlers/files";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

const state = vi.hoisted(() => ({ locale: "en", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useParams: () => ({ locale: state.locale, runId: RUN_ID }),
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

type Shell = "auth" | "app" | "bare";
interface Screen {
  name: string;
  Page: ComponentType;
  shell: Shell;
  search?: string;
  setup?: () => void;
  /** Selector that must be present once the screen has settled. */
  marker?: string;
}

const screens: Screen[] = [
  { name: "sign-in", Page: SignInPage, shell: "auth" },
  { name: "sign-up", Page: SignUpPage, shell: "auth" },
  { name: "forgot-password", Page: ForgotPasswordPage, shell: "auth" },
  {
    name: "reset-password",
    Page: ResetPasswordPage,
    shell: "auth",
    search: "token=t",
  },
  { name: "mfa", Page: MfaPage, shell: "auth" },
  {
    name: "verify-email",
    Page: VerifyEmailPage,
    shell: "auth",
    search: "token=t",
  },
  { name: "home", Page: HomePage, shell: "app" },
  { name: "new-run", Page: NewRunPage, shell: "app" },
  {
    name: "new-run: describe",
    Page: NewRunPage,
    shell: "app",
    marker: "[role=radiogroup]",
    search: `sampleFileIds=${sampleFiles.map((file) => file.id).join(",")}`,
  },
  { name: "runs", Page: RunsPage, shell: "app" },
  { name: "run detail", Page: RunProgressPage, shell: "app" },
  { name: "review", Page: ReviewPage, shell: "app" },
  {
    name: "results",
    Page: ResultsPage,
    shell: "app",
    setup: () =>
      server.use(
        http.get(`/api/v1/workspaces/:ws/runs/${RUN_ID}`, () =>
          HttpResponse.json({ ...run, state: "PARTIAL" }),
        ),
      ),
  },
  { name: "files", Page: FilesPage, shell: "app" },
  { name: "workflows", Page: WorkflowsPage, shell: "app" },
  { name: "settings", Page: SettingsPage, shell: "app" },
  { name: "members", Page: MembersPage, shell: "app" },
  { name: "security", Page: SecurityPage, shell: "app" },
  { name: "loading: home", Page: HomeLoading, shell: "bare" },
  { name: "loading: files", Page: FilesLoading, shell: "bare" },
  { name: "loading: new-run", Page: NewRunLoading, shell: "bare" },
  { name: "loading: runs", Page: RunsLoading, shell: "bare" },
  { name: "loading: run detail", Page: RunLoading, shell: "bare" },
  { name: "loading: results", Page: ResultsLoading, shell: "bare" },
  { name: "loading: review", Page: ReviewLoading, shell: "bare" },
  { name: "loading: settings", Page: SettingsLoading, shell: "bare" },
  { name: "loading: members", Page: MembersLoading, shell: "bare" },
  { name: "loading: security", Page: SecurityLoading, shell: "bare" },
  { name: "loading: workflows", Page: WorkflowsLoading, shell: "bare" },
];

/**
 * Known serious/critical violations, `"<screen>|<locale>": [rule ids]`.
 * Documented, not fixed here (P11.4 audit). The test asserts the exact set,
 * so fixing a page fails the test until its entry is removed.
 */
const KNOWN: Record<string, string[]> = {};

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)(
  "axe: serious and critical violations ($dir)",
  ({ dir, locale, messages }) => {
    it.each(screens)(
      "$name",
      async ({ name, Page, shell, search, setup, marker }) => {
        setup?.();
        state.locale = locale;
        state.search = search ?? "";
        const Layout = { auth: AuthLayout, app: AppLayout, bare: null }[shell];
        const client = new QueryClient({
          defaultOptions: { queries: { retry: false } },
        });
        const { container } = render(
          <div dir={dir} lang={locale}>
            <NextIntlClientProvider locale={locale} messages={messages}>
              <QueryClientProvider client={client}>
                <ThemeProvider defaultTheme="light">
                  {Layout ? (
                    <Layout>
                      <Page />
                    </Layout>
                  ) : (
                    <Page />
                  )}
                </ThemeProvider>
              </QueryClientProvider>
            </NextIntlClientProvider>
          </div>,
        );
        if (shell !== "bare") {
          await waitFor(
            () =>
              expect(container.querySelector("[aria-busy='true']")).toBeNull(),
            { timeout: 1500 },
          ).catch(() => undefined);
        }
        if (marker) {
          await waitFor(() =>
            expect(container.querySelector(marker)).not.toBeNull(),
          );
        }
        expect(container.textContent).not.toBe("");
        const found = await seriousViolations(container);
        expect(found.map((v) => v.rule).sort()).toEqual(
          (KNOWN[`${name}|${locale}`] ?? []).slice().sort(),
        );
      },
    );
  },
);

describe("axe helper", () => {
  it("flags an unlabelled input as critical (positive control)", async () => {
    const { container } = render(<input />);
    expect(await seriousViolations(container)).toMatchObject([
      { rule: "label", impact: "critical" },
    ]);
  });
});
