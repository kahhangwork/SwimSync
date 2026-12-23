import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ClassFormModal } from "./ClassFormModal";

type Form = Parameters<typeof ClassFormModal>[0]["form"];

function show(form: Partial<Form>) {
  render(<ClassFormModal coaches={[]} form={{
    showModal: true, setShowModal: vi.fn(), editingId: null, title: "", coachId: "", day: "", startTime: "", endTime: "",
    locationId: "", rate: "", setsPrice: true, dayLock: "open", categories: [], categoryId: "", capacity: "", colour: null,
    moneyChanged: false, pickerOptions: [], saving: false, saveError: null, ...form,
  } as Form} />);
}

it("a role that sets prices gets the rate field", () => {
  show({});
  expect(screen.getByText("Rate per Lesson (S$)")).toBeTruthy();
});

it("a role that cannot set prices is told a new class starts at S$0", () => {
  show({ setsPrice: false });
  expect(screen.queryByText("Rate per Lesson (S$)")).toBeNull();
  expect(screen.getByText(/starts at S\$0 a lesson.*before its first lesson/)).toBeTruthy();
});

it("a role that only sees prices reads the rate, and one that cannot sees nothing", () => {
  show({ setsPrice: false, editingId: "c1", rate: "35" });
  expect(screen.getByText(/Rate per lesson: S\$35\.00/)).toBeTruthy();
  document.body.innerHTML = "";
  show({ setsPrice: false, editingId: "c1", rate: "" });
  expect(screen.queryByText(/S\$/)).toBeNull();
});
