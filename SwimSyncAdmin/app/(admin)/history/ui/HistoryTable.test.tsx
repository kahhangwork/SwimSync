import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { AuditRow } from "../types";
import { HistoryTable } from "./HistoryTable";

const entry = (over: Partial<AuditRow>): AuditRow => ({
  id: "1",
  created_at: "2026-12-19T13:04:00Z",
  actor_id: "a",
  actor_name: "Sarah Tan",
  action: "class_updated",
  entity_type: "Class",
  entity_id: "c",
  old_value: null,
  new_value: null,
  ...over,
});
const change = () => screen.getAllByRole("cell")[3].textContent;

describe("HistoryTable", () => {
  it("shows the first change, and the rest on click", () => {
    render(
      <HistoryTable
        rows={[entry({ old_value: { a: "1", b: "3" }, new_value: { a: "2", b: "4" } })]}
        loading={false}
        anyFilter={false}
      />
    );
    expect(change()).toBe("a: 1 → 2+1 more");
    fireEvent.click(screen.getByRole("button", { name: "+1 more changes to Class" }));
    expect(document.querySelector("[data-cell-details]")!.textContent).toBe("b: 3 → 4");
  });

  it("an entry with no field changes names the action, not a dash", () => {
    render(<HistoryTable rows={[entry({})]} loading={false} anyFilter={false} />);
    expect(change()).toBe("class_updated");
  });
});
