import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TableFilters } from "./TableFilters";
import { TablePager } from "./TablePager";

const columns = [{ key: "coach", label: "Coach" }, { key: "parent", label: "Parent" }] as const;
const choices = [
  { value: "one", label: "Sam (North)" },
  { value: "two", label: "Sam (South)" },
  { value: null, label: "Blank" },
];

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("applies namesake IDs and blanks together, retaining absent selections and other columns", async () => {
  const onChange = vi.fn();
  const onClear = vi.fn();
  const loadChoices = vi.fn().mockResolvedValue(choices);
  render(<TableFilters columns={columns} filters={{ coach: ["missing"], parent: ["p"] }}
    loadChoices={loadChoices} onChange={onChange} onClear={onClear} narrowed />);
  press("Filters");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Blank" }));
  expect(loadChoices).toHaveBeenCalledWith("coach");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "south" } });
  expect(screen.queryByRole("checkbox", { name: "Sam (North)" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Sam (South)" }));
  expect(onChange).not.toHaveBeenCalled();
  press("Apply");
  expect(onChange).toHaveBeenCalledWith({ coach: ["missing", null, "two"], parent: ["p"] });
  press("Remove Coach filter");
  expect(onChange).toHaveBeenLastCalledWith({ parent: ["p"] });
  press("Clear all");
  expect(onClear).toHaveBeenCalledOnce();
});

it("retries a failed choice request for the selected column", async () => {
  const loadChoices = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error()).mockResolvedValue(choices);
  render(<TableFilters columns={columns} filters={{}} loadChoices={loadChoices}
    onChange={vi.fn()} onClear={vi.fn()} narrowed={false} />);
  press("Filters");
  fireEvent.change(screen.getByRole("combobox", { name: /Filter column/ }), { target: { value: "parent" } });
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  press("Retry");
  await screen.findByRole("checkbox", { name: "Sam (North)" });
  expect(loadChoices.mock.calls).toEqual([["coach"], ["parent"], ["parent"]]);
});

it("pages past 1000, bounds both ends and disables navigation while loading", () => {
  const onOffset = vi.fn();
  const pager = (offset: number, disabled = false) =>
    <TablePager offset={offset} limit={50} total={1001} onOffset={onOffset} disabled={disabled} />;
  const { rerender } = render(pager(0));
  press("Previous");
  rerender(pager(950, true));
  press("Next");
  press("Previous");
  expect(onOffset).not.toHaveBeenCalled();
  rerender(pager(950));
  screen.getByText("951–1000 of 1001");
  press("Next");
  rerender(pager(1000));
  screen.getByText("1001–1001 of 1001");
  press("Next");
  press("Previous");
  expect(onOffset.mock.calls).toEqual([[1000], [950]]);
});

it("keeps pending selections across column switches until Apply", async () => {
  const onChange = vi.fn();
  const loadChoices = vi.fn().mockResolvedValue(choices);
  render(<TableFilters columns={columns} filters={{}} loadChoices={loadChoices}
    onChange={onChange} onClear={vi.fn()} narrowed={false} />);
  press("Filters");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Sam (North)" }));
  fireEvent.change(screen.getByRole("combobox", { name: /Filter column/ }), { target: { value: "parent" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Sam (South)" }));
  expect(onChange).not.toHaveBeenCalled();
  press("Apply");
  expect(onChange).toHaveBeenCalledWith({ coach: ["one"], parent: ["two"] });
});
