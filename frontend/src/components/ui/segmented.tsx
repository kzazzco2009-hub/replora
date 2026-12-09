import type { ButtonHTMLAttributes, ReactNode } from "react";

/** A row of mutually exclusive options that reads as one control. */
export function Segmented({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex gap-0.5 rounded-control border border-line p-0.5"
    >
      {children}
    </div>
  );
}

/** One option. The chosen one is filled (not only recoloured) and `aria-pressed`. */
export function SegmentedOption({
  selected,
  className = "",
  ...props
}: { selected: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-sm font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-focus-ring ${
        selected ? "bg-petrol text-petrol-contrast" : "text-ink"
      } ${className}`}
      {...props}
    />
  );
}
