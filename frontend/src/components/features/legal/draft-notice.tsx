import { AlertTriangle } from "lucide-react";

/** Marks legal copy that still needs a lawyer's review (P17.8). */
export function DraftNotice({ children }: { children: string }) {
  return (
    <div
      role="note"
      className="flex items-start gap-2 rounded-panel border border-line bg-surface-raised p-3 text-sm text-ink"
    >
      <AlertTriangle
        aria-hidden="true"
        size={20}
        strokeWidth={1.75}
        className="mt-0.5 shrink-0 text-review"
      />
      <p>{children}</p>
    </div>
  );
}
