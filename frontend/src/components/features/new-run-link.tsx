import Link from "next/link";
import { useLocale } from "next-intl";
import { buttonClasses } from "@/components/ui/button";
import { useCan } from "@/lib/use-can";

/** The primary action of an empty list: the new run wizard, which is also where files are uploaded. */
export function NewRunLink({ label }: { label: string }) {
  const locale = useLocale();
  const canStart = useCan("runs.create");
  if (!canStart) return null;
  return (
    <Link href={`/${locale}/new-run`} className={buttonClasses("primary")}>
      {label}
    </Link>
  );
}
