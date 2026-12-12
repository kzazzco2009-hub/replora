import nextConfig from "eslint-config-next";
import noPhysicalDirection from "./eslint-rules/no-physical-direction.mjs";

const config = [
  {
    ignores: [
      "src/lib/api/schema.d.ts",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  ...nextConfig,
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      local: { rules: { "no-physical-direction": noPhysicalDirection } },
    },
    rules: { "local/no-physical-direction": "error" },
  },
  // S-60: user text is only ever rendered as text, and never evaluated.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "react/no-danger": ["error", { customComponentNames: ["*"] }],
      "no-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": [
        "error",
        ...[
          "Property[key.name='dangerouslySetInnerHTML']",
          "AssignmentExpression > MemberExpression.left[property.name=/^(inner|outer)HTML$/]",
          "CallExpression[callee.property.name='insertAdjacentHTML']",
          "CallExpression[callee.object.name='document'][callee.property.name=/^write(ln)?$/]",
        ].map((selector) => ({
          selector,
          message: "S-60: render user text as text, never as HTML.",
        })),
      ],
    },
  },
];

export default config;
