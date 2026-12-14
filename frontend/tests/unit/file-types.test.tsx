import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { FileRow } from "../../src/components/features/upload/file-row";
import type { UploadItem } from "../../src/components/features/upload/use-upload-queue";
import {
  FILE_TYPES,
  UPLOAD_ACCEPT,
  fileTypeIcon,
  isFileType,
} from "../../src/lib/files/types";

describe("file types from the schema", () => {
  it("has an icon and a name in both locales for every type", () => {
    expect(FILE_TYPES.length).toBeGreaterThan(0);
    for (const type of FILE_TYPES) {
      expect(fileTypeIcon(type)).toBeTruthy();
      expect(en.fileTypes[type as keyof typeof en.fileTypes]).toBeTruthy();
      expect(ar.fileTypes[type as keyof typeof ar.fileTypes]).toBeTruthy();
    }
  });

  it("keeps the same type names in both message files", () => {
    expect(Object.keys(ar.fileTypes)).toEqual(Object.keys(en.fileTypes));
  });

  it("names the image types the contract does not list yet", () => {
    for (const type of ["png", "jpg", "webp"]) {
      for (const messages of [en, ar]) {
        const names: Record<string, string> = messages.fileTypes;
        expect(names[type]?.trim(), type).toBeTruthy();
      }
    }
  });

  it("filters the file picker by every supported type, and by the old Office and macro formats the server explains", () => {
    const accepted = UPLOAD_ACCEPT.split(",");
    for (const type of FILE_TYPES) expect(accepted).toContain(`.${type}`);
    for (const extension of [".pdf", ".docx", ".pptx", ".xls", ".xml"])
      expect(accepted).toContain(extension);
    for (const extension of [".doc", ".ppt", ".xlsm", ".docm", ".pptm"])
      expect(accepted).toContain(extension);
  });

  it("knows only schema types", () => {
    expect(isFileType("csv")).toBe(true);
    expect(isFileType("exe")).toBe(false);
    expect(isFileType(null)).toBe(false);
  });
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("unsupported file copy ($dir)", ({ dir, locale, messages }) => {
  const item: UploadItem = {
    id: "item-1",
    file: new File(["x"], "payload.bin"),
    status: "rejected",
    progress: 1,
    rejectionCode: "FILE_TYPE_UNSUPPORTED",
  };

  it("lists every supported type by its localized name", () => {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <ul>
              <FileRow item={item} onRemove={() => {}} onRetry={() => {}} />
            </ul>
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const text = screen.getByText(/payload\.bin/).closest("li")?.textContent;
    for (const type of FILE_TYPES) {
      expect(text).toContain(
        messages.fileTypes[type as keyof typeof messages.fileTypes],
      );
    }
    expect(text).not.toContain("{types}");
    expect(text).not.toMatch(/CSV or ZIP|CSV أو ZIP/);
  });

  it.each([
    "FILE_MACROS",
    "FILE_ENCRYPTED",
    "FILE_UNSAFE",
    "FILE_LEGACY_OFFICE",
  ] as const)("says what to do next for %s", (rejectionCode) => {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <ul>
              <FileRow
                item={{ ...item, rejectionCode }}
                onRemove={() => {}}
                onRetry={() => {}}
              />
            </ul>
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const text = screen.getByText(/payload\.bin/).closest("li")?.textContent;
    expect(text).toContain(messages.errors.rejection[rejectionCode]);
  });
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("a ready document ($dir)", ({ dir, locale, messages }) => {
  it.each(["pdf", "docx", "pptx"] as const)(
    "shows the icon and the localized name of %s",
    (detectedType) => {
      const item: UploadItem = {
        id: "item-1",
        file: new File(["x"], "memo.bin"),
        status: "ready",
        progress: 1,
        detectedType,
      };
      render(
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={new QueryClient()}>
              <ul>
                <FileRow item={item} onRemove={() => {}} onRetry={() => {}} />
              </ul>
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>,
      );
      const row = screen.getByText(/memo\.bin/).closest("li");
      expect(
        row?.querySelector(`[data-file-type="${detectedType}"]`),
      ).not.toBeNull();
      expect(row?.textContent).toContain(messages.fileTypes[detectedType]);
    },
  );
});
