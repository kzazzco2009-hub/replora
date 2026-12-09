"use client";

import { useCallback, type ReactNode } from "react";

/**
 * A heading that can take focus when it appears, so a step change does not
 * drop focus on <body> when the clicked button unmounts.
 */
export function FocusHeading({
  as: Tag = "h2",
  autoFocus = false,
  className = "",
  children,
}: {
  as?: "h1" | "h2";
  autoFocus?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useCallback(
    (element: HTMLHeadingElement | null) => {
      if (autoFocus) element?.focus();
    },
    [autoFocus],
  );
  return (
    <Tag
      ref={ref}
      tabIndex={-1}
      className={`outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus-ring ${className}`}
    >
      {children}
    </Tag>
  );
}
