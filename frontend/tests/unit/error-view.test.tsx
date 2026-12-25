import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorView } from "../../src/components/error-view";
import { ApiError, type Problem } from "../../src/lib/api/problem";

const strings = {
  heading: "Something went wrong",
  body: "Please try again. Send the reference below.",
  bodyWithoutReference: "Please try again.",
  retry: "Try again",
  reference: "Reference",
};

function problem(overrides: Partial<Problem> = {}): Problem {
  return {
    type: "about:blank",
    title: "Validation failed",
    status: 422,
    code: "VALIDATION_FAILED",
    detail: "super secret stack detail",
    correlation_id: "01J000000000000000000000",
    errors: null,
    ...overrides,
  };
}

describe("ErrorView", () => {
  it("shows the correlation_id for an ApiError that has one", () => {
    render(
      <ErrorView
        error={new ApiError(problem())}
        reset={() => {}}
        strings={strings}
      />,
    );
    expect(screen.getByText("01J000000000000000000000")).toBeTruthy();
  });

  it.each([
    { dir: "ltr", label: "Reference" },
    { dir: "rtl", label: "الرقم المرجعي" },
  ] as const)(
    "isolates a correlation ID in a $dir error view",
    ({ dir, label }) => {
      const id = "123-ABC-456";
      render(
        <ErrorView
          error={new ApiError(problem({ correlation_id: id }))}
          reset={() => {}}
          dir={dir}
          strings={{ ...strings, reference: label }}
        />,
      );

      const reference = screen.getByTestId("error-reference");
      expect(reference.closest("[dir]")?.getAttribute("dir")).toBe(dir);
      expect(reference.querySelector('bdi[dir="ltr"]')?.textContent).toBe(id);
    },
  );

  it("shows no reference line for an ApiError without a correlation_id (rtl)", () => {
    render(
      <ErrorView
        error={new ApiError(problem({ correlation_id: null }))}
        reset={() => {}}
        dir="rtl"
        strings={strings}
      />,
    );
    expect(screen.queryByTestId("error-reference")).toBeNull();
  });

  it("mentions a reference only when it shows one", () => {
    const { rerender } = render(
      <ErrorView
        error={new Error("boom")}
        reset={() => {}}
        strings={strings}
      />,
    );
    expect(screen.getByText(strings.bodyWithoutReference)).toBeTruthy();
    rerender(
      <ErrorView
        error={new ApiError(problem())}
        reset={() => {}}
        strings={strings}
      />,
    );
    expect(screen.getByText(strings.body)).toBeTruthy();
  });

  it("shows the digest for a plain Error that has one", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<ErrorView error={error} reset={() => {}} strings={strings} />);
    expect(screen.getByText("abc123")).toBeTruthy();
  });

  it("never renders the problem detail or the raw error message", () => {
    render(
      <ErrorView
        error={new ApiError(problem())}
        reset={() => {}}
        strings={strings}
      />,
    );
    expect(screen.queryByText(/super secret stack detail/)).toBeNull();

    render(
      <ErrorView
        error={new Error("do not show this")}
        reset={() => {}}
        strings={strings}
      />,
    );
    expect(screen.queryByText(/do not show this/)).toBeNull();
  });

  it("calls reset when the retry button is clicked", () => {
    const reset = vi.fn();
    render(
      <ErrorView error={new Error("boom")} reset={reset} strings={strings} />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(reset).toHaveBeenCalledOnce();
  });
});
