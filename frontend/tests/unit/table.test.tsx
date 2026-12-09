import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  Table,
  type TableColumn,
  type TableRowData,
} from "../../src/components/ui/table";

type Key = "name" | "amount";

const COLUMNS: TableColumn<Key>[] = [
  { key: "name", header: "Name", rowHeader: true },
  { key: "amount", header: "Amount", numeric: true },
];

const ROWS: TableRowData<Key>[] = [
  { id: "1", cells: { name: "Invoice 001", amount: "120.00" } },
  { id: "2", cells: { name: "Invoice 002", amount: "85.50" } },
];

describe.each(["ltr", "rtl"] as const)("Table (dir=%s)", (dir) => {
  it("renders a visible caption and column headers with scope=col", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    expect(screen.getByText("Invoices")).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: "Name" }).getAttribute("scope"),
    ).toBe("col");
    expect(
      screen
        .getByRole("columnheader", { name: "Amount" })
        .getAttribute("scope"),
    ).toBe("col");
  });

  it("keeps only the first column in view while the rest scrolls sideways (stickyColumn)", () => {
    render(
      <Table
        caption="Invoices"
        columns={COLUMNS}
        rows={ROWS}
        dir={dir}
        stickyColumn
      />,
    );

    const head = screen.getAllByRole("columnheader");
    expect(head[0].className).toContain("sticky");
    expect(head[0].className).toContain("start-0");
    expect(head[0].className).toContain("bg-surface");
    expect(head[1].className).not.toContain("sticky");
    const cell = screen.getByRole("rowheader", { name: "Invoice 001" });
    expect(cell.className).toContain("sticky");
    expect(cell.className).toContain("start-0");
    expect(screen.getByText("120.00").closest("td")?.className).not.toContain(
      "sticky",
    );
    // The table keeps a width of its own, so a narrow screen scrolls it instead of squeezing the names.
    expect(screen.getByRole("table").className).toContain("min-inline-size");
    expect(screen.getByRole("region").className).toContain("overflow-x-auto");
    expect(screen.getByRole("region").className).not.toContain("max-h-96");
  });

  it("renders each row's cells, with a row-header column as scope=row", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    expect(
      screen
        .getByRole("rowheader", { name: "Invoice 001" })
        .getAttribute("scope"),
    ).toBe("row");
    expect(screen.getByText("Invoice 002")).toBeTruthy();
    expect(screen.getByText("120.00")).toBeTruthy();
    expect(screen.getByText("85.50")).toBeTruthy();
  });

  it("does not put dir on a numeric <td>; only its digits span gets dir=ltr", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    const digits = screen.getByText("120.00");
    expect(digits.tagName).toBe("SPAN");
    expect(digits.getAttribute("dir")).toBe("ltr");
    expect(digits.closest("td")?.getAttribute("dir")).toBeNull();
  });

  it("isolates digits with dir=ltr inside a numeric row-header cell too", () => {
    const numericRowHeaderColumns: TableColumn<"amount">[] = [
      { key: "amount", header: "Amount", numeric: true, rowHeader: true },
    ];
    const numericRowHeaderRows: TableRowData<"amount">[] = [
      { id: "1", cells: { amount: "120.00" } },
    ];

    render(
      <Table
        caption="Amounts"
        columns={numericRowHeaderColumns}
        rows={numericRowHeaderRows}
        dir={dir}
      />,
    );

    const digits = screen.getByText("120.00");
    expect(digits.tagName).toBe("SPAN");
    expect(digits.getAttribute("dir")).toBe("ltr");
    expect(digits.closest("th")?.getAttribute("dir")).toBeNull();
  });

  it("gives a numeric column's header the same alignment class as its cells", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    const header = screen.getByRole("columnheader", { name: "Amount" });
    const cell = screen.getByText("120.00").closest("td");
    expect(header.className).toContain("text-end");
    expect(cell?.className).toContain("text-end");
  });

  it("puts dir on the scroll container, not the table", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    expect(
      screen.getByRole("region", { name: "Invoices" }).getAttribute("dir"),
    ).toBe(dir);
    expect(screen.getByRole("table").getAttribute("dir")).toBeNull();
  });

  it("shows the empty state only when there are no rows and it is not loading", () => {
    render(
      <Table
        caption="Invoices"
        columns={COLUMNS}
        rows={[]}
        emptyState={<p>No invoices yet.</p>}
        dir={dir}
      />,
    );

    expect(screen.getByText("No invoices yet.")).toBeTruthy();
  });

  it("does not show the empty state when there are rows", () => {
    render(
      <Table
        caption="Invoices"
        columns={COLUMNS}
        rows={ROWS}
        emptyState={<p>No invoices yet.</p>}
        dir={dir}
      />,
    );

    expect(screen.queryByText("No invoices yet.")).toBeNull();
  });

  it("shows the loading node instead of rows, and sets aria-busy", () => {
    render(
      <Table
        caption="Invoices"
        columns={COLUMNS}
        rows={ROWS}
        loading={<p>Loading invoices…</p>}
        dir={dir}
      />,
    );

    expect(screen.getByText("Loading invoices…")).toBeTruthy();
    expect(screen.queryByText("Invoice 001")).toBeNull();
    expect(screen.getByRole("table").getAttribute("aria-busy")).toBe("true");
  });

  it("wraps the table in a focusable, labelled scroll region", () => {
    render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    const region = screen.getByRole("region", { name: "Invoices" });
    expect(region.getAttribute("tabIndex")).toBe("0");
    expect(region.className).toContain("overflow-x-auto");
  });

  it("uses only logical alignment classes, never a physical one", () => {
    const { container } = render(
      <Table caption="Invoices" columns={COLUMNS} rows={ROWS} dir={dir} />,
    );

    for (const re of [
      /\btext-left\b/,
      /\btext-right\b/,
      /\bml-\d/,
      /\bmr-\d/,
      /\bpl-\d/,
      /\bpr-\d/,
    ]) {
      expect(re.test(container.innerHTML)).toBe(false);
    }
  });
});
