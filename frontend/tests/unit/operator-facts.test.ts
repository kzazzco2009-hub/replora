import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import {
  FAKE_OPERATOR_FACTS,
  OPERATOR_ENV,
  operatorFacts,
} from "../../src/lib/legal/operator-facts";

/** Every `{name}` placeholder in the legal messages (privacy and terms). */
function placeholders(messages: { privacy: object; terms: object }) {
  const text = JSON.stringify([messages.privacy, messages.terms]);
  return new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]));
}

const production = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
const real = Object.fromEntries(
  Object.values(OPERATOR_ENV).map((name) => [name, `real ${name}`]),
);

describe("operator placeholders", () => {
  it.each([
    ["en", en],
    ["ar", ar],
  ])("%s: placeholders and variables match one to one", (_, messages) => {
    expect([...placeholders(messages)].sort()).toEqual(
      Object.keys(OPERATOR_ENV).sort(),
    );
  });

  it("uses server-only variable names", () => {
    for (const name of Object.values(OPERATOR_ENV)) {
      expect(name).toMatch(/^LEGAL_/);
    }
  });

  it(".env.example holds the fake values for every variable", () => {
    const file = readFileSync(
      join(import.meta.dirname, "../../.env.example"),
      "utf8",
    );
    const values = Object.fromEntries(
      [...file.matchAll(/^(\w+)="(.*)"$/gm)].map((match) => [
        match[1],
        match[2],
      ]),
    );
    expect(values).toEqual(
      Object.fromEntries(
        Object.entries(OPERATOR_ENV).map(([key, name]) => [
          name,
          FAKE_OPERATOR_FACTS[key as keyof typeof OPERATOR_ENV],
        ]),
      ),
    );
  });
});

describe("operatorFacts", () => {
  it("uses the fake values outside production", () => {
    expect(operatorFacts({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toEqual(
      FAKE_OPERATOR_FACTS,
    );
  });

  it("reads the three variables in production", () => {
    expect(operatorFacts({ ...production, ...real })).toEqual({
      operatorName: "real LEGAL_OPERATOR_NAME",
      operatorCountry: "real LEGAL_OPERATOR_COUNTRY",
      contactEmail: "real LEGAL_CONTACT_EMAIL",
    });
  });

  it.each(Object.values(OPERATOR_ENV))(
    "fails a production build when %s is missing or blank",
    (name) => {
      expect(() =>
        operatorFacts({ ...production, ...real, [name]: undefined }),
      ).toThrow(name);
      expect(() =>
        operatorFacts({ ...production, ...real, [name]: "  " }),
      ).toThrow(name);
    },
  );
});
