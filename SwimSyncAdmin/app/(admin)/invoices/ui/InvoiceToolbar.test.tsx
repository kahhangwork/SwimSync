import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InvoiceToolbar } from "./InvoiceToolbar";

function setup() {
  const props = {
    searchField: "student" as const, setSearchField: vi.fn(), search: "", setSearch: vi.fn(),
    statusFilter: "Outstanding", setStatusFilter: vi.fn(),
    filters: { status: ["Outstanding", "Overdue", "Claimed"] }, setFilters: vi.fn(),
    loadChoices: vi.fn().mockResolvedValue([{ value: "child-id", label: "Sam" }]),
    clearAll: vi.fn(), exportDisabled: false, remindersDisabled: false,
    onExportCsv: vi.fn(), onOpenQueue: vi.fn(), exportNotice: null, total: 57, shown: 13,
  };
  render(<InvoiceToolbar {...props} />);
  return props;
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("offers all nine invoice columns and adds a student ID to the outstanding tags", async () => {
  const props = setup();
  press("Filters");
  const column = screen.getByLabelText("Filter column") as HTMLSelectElement;
  expect(Array.from(column.options, option => [option.label, option.value])).toEqual([
    ["Parent", "parent_name"], ["Student", "student_names"], ["Month", "billing_month"],
    ["Gross", "gross_amount"], ["Package", "package_applied"], ["Credit", "credit_applied"],
    ["Net", "net_amount"], ["Due", "due_date"], ["Status", "status"],
  ]);
  fireEvent.change(column, { target: { value: "student_names" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Sam" }));
  expect(props.loadChoices).toHaveBeenLastCalledWith("student_names");
  press("Apply");
  expect(props.setFilters).toHaveBeenCalledWith({ ...props.filters, student_names: ["child-id"] });
  press("Remove Status filter");
  expect(props.setFilters).toHaveBeenLastCalledWith({});
  press("Clear all");
  expect(props.clearAll).toHaveBeenCalledOnce();
});

it("keeps search, shortcuts and batch actions available with active filters", () => {
  const props = setup();
  expect(screen.getByRole("button", { name: "Outstanding", pressed: true })).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("Search student name…"), { target: { value: "Sam" } });
  expect(props.setSearch).toHaveBeenCalledWith("Sam");
  fireEvent.change(screen.getByLabelText("Search by"), { target: { value: "parent" } });
  expect(props.setSearchField).toHaveBeenCalledWith("parent");
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 13 of 57 invoices");
  expect(screen.getByRole("link", { name: "Credit notes" }).getAttribute("href")).toBe("/credit-notes");
  press("Overdue");
  expect(props.setStatusFilter).toHaveBeenCalledWith("Overdue");
  press("Claimed");
  expect(props.setStatusFilter).toHaveBeenCalledWith("Claimed");
  press("Export CSV");
  expect(props.onExportCsv).toHaveBeenCalledOnce();
  press("WhatsApp reminders");
  expect(props.onOpenQueue).toHaveBeenCalledOnce();
});
