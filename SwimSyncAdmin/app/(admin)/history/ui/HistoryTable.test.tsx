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
const emma = "16950000-0000-0000-0000-000000000001";
const other = "16950000-0000-0000-0000-000000000002";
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

  it("names the student and the levels it moved between", () => {
    render(
      <HistoryTable
        rows={[entry({ entity_type: "Student", entity_id: emma, old_value: { level_id: emma }, new_value: { level_id: other } })]}
        names={{
          students: new Map([[emma, "Emma Ong"]]),
          tenant_levels: new Map([[emma, "Seahorse"], [other, "Dolphin"]]),
        }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(change()).toBe("Emma Ong · level_id: Seahorse → Dolphin");
    expect(screen.getByText("Emma Ong").title).toBe(emma);
    expect(screen.getByText("Seahorse").title).toBe(emma);
    expect(screen.getByText("Dolphin").title).toBe(other);
  });

  it("keeps ids it cannot name and adds no subject", () => {
    render(
      <HistoryTable
        rows={[entry({ entity_type: "Student", entity_id: emma, old_value: { level_id: emma }, new_value: { level_id: other } })]}
        names={{ tenant_levels: new Map([[other, "Dolphin"]]) }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(change()).toBe(`level_id: ${emma} → Dolphin`);
  });

  it("lists a change between two students with one name", () => {
    render(
      <HistoryTable
        rows={[entry({ old_value: { student_id: emma }, new_value: { student_id: other } })]}
        names={{ students: new Map([[emma, "Emma Ong"], [other, "Emma Ong"]]) }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(change()).toBe(`student_id: Emma Ong (${emma}) → Emma Ong (${other})`);
  });

  it("tells two students with one name apart when each has a row", () => {
    const moved = { old_value: { level_id: emma }, new_value: { level_id: other } };
    render(
      <HistoryTable
        rows={[
          entry({ id: emma, entity_type: "Student", entity_id: emma, ...moved }),
          entry({ id: other, entity_type: "Student", entity_id: other, ...moved }),
        ]}
        names={{
          students: new Map([[emma, "Emma Ong"], [other, "Emma Ong"]]),
          tenant_levels: new Map([[emma, "Seahorse"], [other, "Dolphin"]]),
        }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(screen.getAllByText(/^Emma Ong/).map(el => el.textContent)).toEqual([`Emma Ong (${emma})`, `Emma Ong (${other})`]);
  });

  it("names the subject before the action when nothing else changed", () => {
    render(
      <HistoryTable
        rows={[entry({ entity_id: emma })]}
        names={{ classes: new Map([[emma, "Seahorses"]]) }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(change()).toBe("Seahorses · class_updated");
  });

  it.each([
    ["holiday_voided", "Tenant", "Holiday voided"],
    ["holiday_restored", "Tenant", "Holiday restored"],
    ["substitute_assigned", "lesson_session", "Substitute assigned"],
    ["substitute_changed", "lesson_session", "Substitute changed"],
    ["substitute_removed", "lesson_session", "Substitute removed"],
    ["lesson_cancelled", "lesson_session", "Created lesson_session"],
  ])("says what %s means", (action, entity_type, label) => {
    render(
      <HistoryTable
        rows={[entry({ action, entity_type, old_value: null, new_value: { holiday_date: "2026-12-25" } })]}
        loading={false}
        anyFilter={false}
      />
    );
    expect(screen.getAllByRole("row")[1].children[2].textContent).toBe(label);
  });

  it("shows which lesson each substitute row is about", () => {
    const lesson = (day: string) => ({ class_id: emma, class_title: "Old title", session_date: day });
    const swap = { action: "substitute_changed", entity_type: "lesson_session", old_value: { coach_id: emma } };
    render(
      <HistoryTable
        rows={[
          entry({ ...swap, id: "1", new_value: { ...lesson("2026-12-19"), coach_id: other } }),
          entry({ ...swap, id: "2", new_value: { ...lesson("2026-12-26"), coach_id: other } }),
          entry({ id: "3", action: "substitute_assigned", entity_type: "lesson_session", new_value: { ...lesson("2026-12-26"), coach_id: other } }),
          entry({ id: "4", action: "substitute_removed", entity_type: "lesson_session", old_value: { ...lesson("2026-12-26"), class_id: other, coach_id: other } }),
        ]}
        names={{ classes: new Map([[emma, "Seahorses"]]), coaches: new Map([[emma, "Ann"], [other, "Bob"]]) }}
        loading={false}
        anyFilter={false}
      />
    );
    expect(screen.getAllByRole("row").slice(1).map((row) => row.children[3].textContent)).toEqual([
      "Seahorses, Sat 19 Dec 2026 · coach_id: Ann → Bob",
      "Seahorses, Sat 26 Dec 2026 · coach_id: Ann → Bob",
      "Seahorses, Sat 26 Dec 2026 · coach_id: Bob",
      "Old title, Sat 26 Dec 2026 · coach_id: Bob",
    ]);
  });

  it("draws initials for a known person only", () => {
    render(
      <HistoryTable
        rows={[
          entry({}),
          entry({ id: "2", actor_id: "abcd1234-5678", actor_name: null }),
          entry({ id: "3", actor_id: null, actor_name: null }),
          entry({ id: "4", actor_id: "abcd1234-5678", actor_name: " " }),
        ]}
        loading={false}
        anyFilter={false}
      />
    );
    const who = screen.getAllByRole("row").slice(1).map((row) => row.children[1]);
    expect(who.map((cell) => cell.textContent)).toEqual([
      "Sarah Tan", "unknown user (abcd1234…)", "system", "unknown user (abcd1234…)",
    ]);
    expect(who.map((cell) => cell.querySelector("[data-initials]")?.getAttribute("data-initials"))).toEqual([
      "ST", undefined, undefined, undefined,
    ]);
  });

  it("an empty history shows the drawing, a narrowed or loading one keeps the table", () => {
    const { rerender } = render(<HistoryTable rows={[]} loading={false} anyFilter={false} />);
    expect(screen.getByText("No changes recorded.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    rerender(<HistoryTable rows={[]} loading={false} anyFilter />);
    expect(screen.getByRole("table").textContent).toContain("No changes match these filters.");
    rerender(<HistoryTable rows={[]} loading anyFilter={false} />);
    expect(screen.getByRole("table").textContent).toContain("Loading…");
    expect(screen.queryByText("No changes recorded.")).toBeNull();
  });
});
