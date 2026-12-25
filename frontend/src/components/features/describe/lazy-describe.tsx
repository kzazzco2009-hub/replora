"use client";

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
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

/** The server renders these too, so a page that opens on Describe arrives with its content. */
const DynamicDescribeStep = dynamic(
  () => import("./describe-step").then((described) => described.DescribeStep),
  { loading: Pending },
);
const DynamicDraftCreated = dynamic(
  () => import("./describe-step").then((described) => described.DraftCreated),
  { loading: Pending },
);

/** The step at once when its code is already loaded (no skeleton frame), else after the fetch. */
export function LazyDescribeStep(props: DescribeStepProps) {
  const [step] = useState(loaded);
  const Step = step?.DescribeStep ?? DynamicDescribeStep;
  return <Step {...props} />;
}

export function LazyDraftCreated(
  props: Parameters<DescribeModule["DraftCreated"]>[0],
) {
  const [step] = useState(loaded);
  const Draft = step?.DraftCreated ?? DynamicDraftCreated;
  return <Draft {...props} />;
}
