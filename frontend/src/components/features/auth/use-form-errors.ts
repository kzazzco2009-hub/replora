import { useEffect, useRef, useState, type RefObject } from "react";

/** The first invalid field, else the form's alert. */
function focusProblem(
  form: RefObject<HTMLFormElement | null>,
  alert: RefObject<HTMLDivElement | null>,
) {
  const invalid = form.current?.querySelector<HTMLElement>(
    '[aria-invalid="true"]',
  );
  (invalid ?? alert.current)?.focus();
}

/**
 * Field checks in the app's language in place of the browser's bubbles (the form is `noValidate`),
 * and focus on whatever is wrong once it has rendered.
 */
export function useFormErrors(serverError: unknown) {
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  /** Message keys by input `name`. */
  const [fieldChecks, setFieldChecks] = useState<Record<string, string>>({});

  useEffect(() => {
    if (serverError) focusProblem(formRef, alertRef);
  }, [serverError]);
  useEffect(() => {
    if (Object.keys(fieldChecks).length) focusProblem(formRef, alertRef);
  }, [fieldChecks]);

  /** True when every `required` and `type="email"` input passes. */
  function check() {
    const found: Record<string, string> = {};
    for (const input of formRef.current!.querySelectorAll("input")) {
      if (input.validity.valueMissing)
        found[input.name] = "errors.validation.MISSING";
      else if (input.validity.typeMismatch)
        found[input.name] = "errors.validation.INVALID_EMAIL";
    }
    setFieldChecks(found);
    return Object.keys(found).length === 0;
  }

  return { formRef, alertRef, fieldChecks, check };
}
