import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

/** Every template's draft is explained by `plans.<template id>` (backend `planner/template.py`). */
describe.each([
  ["en", en],
  ["ar", ar],
])("the plan explanations (%s)", (_locale, messages) => {
  it("cover every template", () => {
    expect(Object.keys(messages.plans).sort()).toEqual(
      Object.keys(messages.templates).sort(),
    );
  });
});
