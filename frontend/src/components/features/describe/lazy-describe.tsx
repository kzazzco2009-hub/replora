"use client";

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useMounted } from "@/lib/use-mounted";
import type { DescribeStepProps } from "./describe-step";

type DescribeModule = typeof import("./describe-step");

let loaded: DescribeModule | null = null;

/**
 * Fetches the Describe step's code (the Select and the draft screens) outside the page's first
 * load. The wizard calls it as soon as there is a file, so the step is usually there by "Next".
 */
export function loadDescribe() {
  return import("./describe-step").then((described) => (loaded = described));
}

function Pending() {
  const t = useTranslations("newRunWizard");
  return <Skeleton variant="card" aria-label={t("stepDescribe")} />;
}

const step = () =>
  import("./describe-step").then((described) => described.DescribeStep);
const draft = () =>
  import("./describe-step").then((described) => described.DraftCreated);

/**
 * A skeleton while the code loads. On a page that opens on this step there is none, or the server's
 * content would stay hidden behind it until a script runs (NFR-5).
 */
const DescribeStepLater = dynamic(step, { loading: Pending });
const DescribeStepFirst = dynamic(step);
const DraftCreatedLater = dynamic(draft, { loading: Pending });
const DraftCreatedFirst = dynamic(draft);

/** The step at once when its code is already loaded (no skeleton frame), else after the fetch. */
export function LazyDescribeStep(props: DescribeStepProps) {
  const mounted = useMounted();
  const [Step] = useState(
    () =>
      (mounted ? loaded?.DescribeStep : DescribeStepFirst) ?? DescribeStepLater,
  );
  return <Step {...props} />;
}

export function LazyDraftCreated(
  props: Parameters<DescribeModule["DraftCreated"]>[0],
) {
  const mounted = useMounted();
  const [Draft] = useState(
    () =>
      (mounted ? loaded?.DraftCreated : DraftCreatedFirst) ?? DraftCreatedLater,
  );
  return <Draft {...props} />;
}
