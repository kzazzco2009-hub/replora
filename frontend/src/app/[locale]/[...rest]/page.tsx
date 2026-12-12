import { notFound } from "next/navigation";

/** An unmatched URL under a locale renders `[locale]/not-found.tsx`, inside the locale layout. */
export default function UnmatchedPage() {
  notFound();
}
