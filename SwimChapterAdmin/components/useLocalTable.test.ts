import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useLocalTable, type LocalColumn } from "./useLocalTable";

const rows = Array.from({ length: 1001 }, (_, n) => ({
  id: String(n).padStart(4, "0"), label: n === 1000 ? "Other %" : "Group", count: n === 0 ? null : n % 10,
}));
type Row = typeof rows[number];
const columns: LocalColumn<Row, "name" | "count">[] = [
  { key: "name", label: "Name", text: r => r.label },
  { key: "count", label: "Count", text: r => r.count === null ? null : String(r.count), sort: r => r.count },
];
const identity = (r: Row) => r.id;
function useExample(input: Row[]) {
  return useLocalTable(input, columns, identity, { key: "count", dir: "asc" });
}

it("sorts the complete set before paging with stable ties and blanks last", () => {
  const { result, rerender } = renderHook(useExample, { initialProps: rows.slice().reverse() });
  expect(result.current.visible.map(identity)).toEqual(rows.filter(r => r.count === 0).slice(0, 50).map(identity));
  act(() => result.current.pager.onOffset(1000));
  expect(result.current.visible.map(identity)).toEqual(["0000"]);
  act(() => result.current.sort.toggle("count"));
  expect(result.current.visible.map(identity)).toEqual(rows.filter(r => r.count === 9).slice(0, 50).map(identity));
  act(() => result.current.pager.onOffset(1000));
  expect(result.current.visible.map(identity)).toEqual(["0000"]);
  rerender(rows.slice(0, 1000));
  expect(result.current.pager.offset).toBe(950);
  rerender([]);
  expect(result.current.visible).toEqual([]);
});

it("finds the last value, intersects multi-select filters, ignores its own column and clears", async () => {
  const { result } = renderHook(useExample, { initialProps: rows });
  act(() => result.current.filterProps.onChange({ name: ["Group"], count: ["0", null] }));
  expect(result.current.total).toBe(100);
  expect(await result.current.filterProps.loadChoices("name")).toEqual([
    { value: "Group", label: "Group" }, { value: "Other %", label: "Other %" },
  ]);
  act(() => result.current.onSearch("%"));
  expect(result.current.total).toBe(0);
  act(() => result.current.filterProps.onClear());
  expect(result.current.total).toBe(1001);
  act(() => result.current.onSearch("OTHER %"));
  expect(result.current.visible.map(identity)).toEqual(["1000"]);
});
