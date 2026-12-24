"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentType } from "react";
import type { DialogProps } from "./dialog";
import type { SheetProps } from "./sheet";

/** Loads an overlay's code when it first opens, not with the page; it stays mounted after. */
export function untilOpened<P extends { open: boolean }>(
  load: () => Promise<ComponentType<P>>,
) {
  const Overlay = dynamic(load, { ssr: false });
  return function LazyOverlay(props: P) {
    const [opened, setOpened] = useState(props.open);
    if (props.open && !opened) setOpened(true);
    return opened ? <Overlay {...props} /> : null;
  };
}

export const LazyDialog = untilOpened<DialogProps>(() =>
  import("./dialog").then((module) => module.Dialog),
);

export const LazySheet = untilOpened<SheetProps>(() =>
  import("./sheet").then((module) => module.Sheet),
);
