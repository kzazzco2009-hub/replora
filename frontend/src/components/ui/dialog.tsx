"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type ReactNode } from "react";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog's accessible name; always rendered visibly (design.md §9). */
  title: string;
  closeLabel: string;
  description?: string;
  /** For a picture or a page: up to 64rem instead of 28rem. */
  wide?: boolean;
  children: ReactNode;
}

/** design.md §3: dialogs use radius-dialog and surface-raised elevation.
 * Callers open it from state, not a Radix Trigger, so Radix has nothing to
 * return focus to: the element focused at open gets it back on close. A field
 * that should start focused takes `data-autofocus`, not `autoFocus`: that one
 * runs first, so Radix never reports the open and the opener is lost. */
export function Dialog({
  open,
  onOpenChange,
  title,
  closeLabel,
  description,
  wide = false,
  children,
}: DialogProps) {
  const opener = useRef<Element | null>(null);

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        {/* Scrim stays the same dark colour in both themes: it darkens
            whatever is behind it, so it must not flip with --ink. */}
        <RadixDialog.Overlay className="fixed inset-0 bg-black/50" />
        <RadixDialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement;
            const content = event.currentTarget as HTMLElement;
            const first =
              content.querySelector<HTMLElement>("[data-autofocus]");
            if (!first) return;
            event.preventDefault();
            first.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current instanceof HTMLElement) opener.current.focus();
          }}
          className={`fixed inset-0 m-auto flex h-fit max-h-[85vh] w-[90vw] flex-col gap-3 overflow-y-auto rounded-dialog bg-surface-raised p-6 text-ink outline-none ${wide ? "max-w-5xl" : "max-w-md"}`}
        >
          <div className="flex items-start justify-between gap-4">
            <RadixDialog.Title className="text-lg font-semibold">
              {title}
            </RadixDialog.Title>
            <RadixDialog.Close
              aria-label={closeLabel}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <X aria-hidden="true" size={20} strokeWidth={1.75} />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="text-sm text-ink-muted">
              {description}
            </RadixDialog.Description>
          ) : null}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
