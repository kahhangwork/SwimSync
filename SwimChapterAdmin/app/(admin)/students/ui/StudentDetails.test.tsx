import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ActionsDrawer } from "./ActionsDrawer";
import type { StudentRow } from "../types";

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("../domain/loadDetails", () => ({ load }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

function show(id: string, readOnly = true) {
  const student = {
    id,
    full_name: "Example",
    is_active: true,
    classes: [],
    parent_id: "p1",
  } as unknown as StudentRow;
  const callback = vi.fn();
  return (
    <ActionsDrawer
      key={id}
      tenant="t1"
      drawer={{ drawerFor: student, drawerReferral: null, open: callback, close: callback }}
      onGrade={callback}
      onInvite={callback}
      onContact={callback}
      onRename={callback}
      onGender={callback}
      onDob={callback}
      onActive={callback}
      onInactive={callback}
      onAddClass={callback}
      onRemove={callback}
      readOnly={readOnly}
      classColour={(id) => (id === "c1" ? "rose" : null)}
    />
  );
}
describe("family details", () => {
  it("keeps both parents grouped and respects view-only access", async () => {
    load.mockResolvedValue({
      child: {
        parent_students: ["A", "B"].map((name) => ({
          parents: {
            id: name,
            address: name + " Street",
            postal_code: "123456",
            profiles: { full_name: name, email: name + "@example.com" },
          },
        })),
      },
    });
    const { rerender } = render(show("s1"));
    fireEvent.click(screen.getByRole("button", { name: "Family" }));
    expect(await screen.findByText("A Street, 123456")).toBeTruthy();
    expect(screen.getByText("B Street, 123456")).toBeTruthy();
    expect(screen.queryByText("Contact details")).toBeNull();
    load.mockResolvedValue(null);
    rerender(show("s2"));
    expect(screen.queryByText("A Street, 123456")).toBeNull();
    expect(await screen.findByText(/Could not load student details/)).toBeTruthy();
  });
});

it("flags uncertain provisional numbers for manual review",async()=>{
  load.mockResolvedValue({child:{parent_students:[],provisional_contact_phone:"91234567 mum"}});
  render(show("s3"));
  fireEvent.click(screen.getByRole("button",{name:"Family"}));
  expect(await screen.findByText(/verify this number/i)).toBeTruthy();
});

it("shows a class's colour beside its title in Enrolments, and none for a class it cannot read", async () => {
  const enrolment = { is_active: true, enrolled_at: null, unenrolled_at: null };
  load.mockResolvedValue({ child: { student_class_enrolments: [
    { ...enrolment, classes: { id: "c1", title: "Lane A" } }, { ...enrolment, classes: null },
  ] }, grades: [] });
  render(show("s4"));
  fireEvent.click(screen.getByRole("button", { name: "Swimming" }));
  const row = await screen.findByText(/Lane A/);
  expect(row.textContent).toBe("Lane A · — – Present");
  expect(row.querySelector(".bg-rose-500")).toBeTruthy();
  expect(screen.getByText(/Class unavailable/).querySelector("[aria-hidden]")).toBeNull();
});

it("a progress timeline that fails hides nothing else on the Swimming tab", async () => {
  load.mockResolvedValue({ child: { student_class_enrolments: [] }, grades: [{ id: "g1", skill: "Glide", grade: "Mastered" }] });
  render(show("s5", false));
  fireEvent.click(screen.getByRole("button", { name: "Swimming" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load progress.");
  expect(screen.getByText("Glide · Mastered")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Grade skills" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "+ Add class" })).toBeTruthy();
});
