"use client";

import dynamic from "next/dynamic";

/** Same height as a Select (label, then a 44 px box), so nothing moves when the code arrives. */
function Placeholder() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5">
      <span className="text-sm">&nbsp;</span>
      <span className="min-h-11 min-w-24 rounded-control border border-line bg-surface" />
    </div>
  );
}

/** A Select whose code loads when one is first shown, for pages where most people never see it. */
export const LazySelect = dynamic(
  () => import("./select").then((module) => module.Select),
  { ssr: false, loading: Placeholder },
);
