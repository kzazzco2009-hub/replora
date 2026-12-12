import { useId, type ReactNode } from "react";

/** One file as the Files page shows it, in the table or as a card. */
export interface ListedFile {
  id: string;
  name: string;
  type: ReactNode;
  size: string;
  created: ReactNode;
  /** The row's buttons, when the user has any. */
  actions: ReactNode;
}

/**
 * The files below `md`, where the table would not fit (P11 N-02). A name wraps
 * between words, and breaks inside one only when it is wider than the card.
 */
export function FileCards({
  label,
  files,
}: {
  label: string;
  files: ListedFile[];
}) {
  const prefix = useId();
  return (
    // The explicit role keeps the list in Safari, which drops it without bullets.
    <ul
      role="list"
      aria-label={label}
      className="flex flex-col gap-2 md:hidden"
    >
      {files.map((file) => (
        <li
          key={file.id}
          aria-labelledby={`${prefix}${file.id}`}
          className="flex items-center gap-3 rounded-control border border-line bg-surface p-3"
        >
          {/* Not a grid: its column would grow to the longest word. */}
          <div className="min-w-0 flex-1 space-y-1">
            <p id={`${prefix}${file.id}`} className="font-medium">
              <bdi className="whitespace-pre-wrap wrap-break-word">
                {file.name}
              </bdi>
            </p>
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
              {file.type}
              <span dir="ltr">{file.size}</span>
              {file.created}
            </p>
          </div>
          {file.actions && <div className="shrink-0">{file.actions}</div>}
        </li>
      ))}
    </ul>
  );
}
