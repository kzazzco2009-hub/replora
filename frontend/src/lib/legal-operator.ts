/** Placeholder name in the legal messages -> server-only env variable (never `NEXT_PUBLIC_`). */
export const OPERATOR_ENV = {
  operatorName: "LEGAL_OPERATOR_NAME",
  operatorCountry: "LEGAL_OPERATOR_COUNTRY",
  contactEmail: "LEGAL_CONTACT_EMAIL",
} as const;

export type OperatorFacts = Record<keyof typeof OPERATOR_ENV, string>;

/** Clearly fake values for dev and test; the same ones as `.env.example`. */
export const FAKE_OPERATOR_FACTS: OperatorFacts = {
  operatorName: "Example Operator",
  operatorCountry: "Exampleland",
  contactEmail: "legal@example.invalid",
};

/** The operator facts of the legal pages. A production build fails when one is missing or empty. */
export function operatorFacts(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === "production";
  const entries = Object.entries(OPERATOR_ENV) as [
    keyof OperatorFacts,
    string,
  ][];
  const missing = entries.filter(([, name]) => !env[name]?.trim());
  if (production && missing.length) {
    throw new Error(
      `Legal operator facts are missing: set ${missing.map(([, name]) => name).join(", ")} in the hosting environment (see docs/frontend/legal-content.md).`,
    );
  }
  return Object.fromEntries(
    entries.map(([key, name]) => [
      key,
      env[name]?.trim() || FAKE_OPERATOR_FACTS[key],
    ]),
  ) as OperatorFacts;
}
