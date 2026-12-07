"use client";

import { useFormatters } from "@/lib/use-formatters";

/**
 * A localized date and time. The `<bdi>` isolates it from the text around it
 * and lets the string pick its own direction: forcing `ltr` garbles Arabic.
 */
export function DateTime({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const { formatDateTime } = useFormatters();
  return (
    <time dateTime={value} className={className}>
      <bdi>{formatDateTime(value)}</bdi>
    </time>
  );
}
