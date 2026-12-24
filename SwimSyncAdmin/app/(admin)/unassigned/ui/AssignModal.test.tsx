import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { StartsOnState } from "@/components/StartsOnField";
import { AssignModal } from "./AssignModal";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

it("disables only identical classes and says why", () => {
  const twin = { title: "Squad", day_of_week: "friday", start_time: "09:00:00" };
  render(<AssignModal
    assignModal={{ id: "s1", full_name: "Kai", parent_name: "Priya", coverage: null }}
    onClose={vi.fn()} coaches={[{ id: "k1", full_name: "Ana" }]}
    classOptions={[
      { id: "c1", ...twin, student_count: 1 }, { id: "c2", ...twin, student_count: 2 },
      { id: "c3", ...twin, day_of_week: "monday", student_count: 3 },
    ]}
    selectedCoachId="k1" selectCoach={vi.fn()} selectedClassId="" setSelectedClassId={vi.fn()}
    start={{} as StartsOnState} assigning={false} assignError={null} handleAssign={vi.fn()}
  />);
  const options = screen.getAllByRole<HTMLOptionElement>("option").filter(o => /^c/.test(o.value));
  expect(options.map(o => [o.value, o.disabled])).toEqual([["c1", true], ["c2", true], ["c3", false]]);
  expect(screen.getByRole("alert").textContent).toMatch(/identical/);
});

it("tells two coaches with one name apart", () => {
  render(<AssignModal
    assignModal={{ id: "s1", full_name: "Kai", parent_name: "Priya", coverage: null }} onClose={vi.fn()}
    coaches={[{ id: "k1", full_name: "Ana", email: "a1@x.test" }, { id: "k2", full_name: "Ana", email: "a2@x.test" }, { id: "k3", full_name: "Bo", email: "b@x.test" }]}
    classOptions={[]} selectedCoachId="" selectCoach={vi.fn()} selectedClassId="" setSelectedClassId={vi.fn()}
    start={{} as StartsOnState} assigning={false} assignError={null} handleAssign={vi.fn()}
  />);
  expect(screen.getAllByRole<HTMLOptionElement>("option").filter(o => /^k/.test(o.value)).map(o => o.textContent))
    .toEqual(["Ana · a1@x.test", "Ana · a2@x.test", "Bo"]);
});
