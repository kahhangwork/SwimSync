import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FamilyReviews } from "./FamilyReviews";

const api = vi.hoisted(() => ({ read: vi.fn(), review: vi.fn() }));
vi.mock("../dao/invoices.rpc", () => ({ familyReviews: api.read }));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: true, review: api.review }) }));
const row = { student_id: "ava", student_name: "Ava", lesson_session_id: "nine", lesson_day: "2026-09-01",
  parent_id: "parent", parent_name: "Family One" };
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("requires a reason and reloads only after confirmed financial review", async () => {
  api.read.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
  api.review.mockResolvedValueOnce({ confirmed: true });
  const refresh = vi.fn();
  render(<FamilyReviews school="school" onChanged={refresh} />);
  const button = await screen.findByRole("button", { name: "Review family" });
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Checked enrolment" } });
  fireEvent.click(button);
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(api.review).toHaveBeenCalledWith("confirm_family", { student: "ava", session: "nine", parent: "parent", reason: "Checked enrolment" });
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
});
it("keeps other typed reasons only for the same student, session and family after confirmation", async () => {
  const second = { ...row, lesson_session_id: "ten", parent_name: "Family Two", parent_id: "two" };
  const third = { ...row, student_id: "ben", parent_name: "Family Three", parent_id: "three" };
  api.read.mockResolvedValueOnce([row, second, third])
    .mockResolvedValueOnce([{ ...third, parent_id: "four", parent_name: "Family Four" }, second]);
  api.review.mockResolvedValueOnce({ confirmed: true });
  render(<FamilyReviews school="school" onChanged={vi.fn()} />);
  for (const family of ["One", "Two", "Three"]) {
    const field = await screen.findByLabelText(new RegExp("Family " + family));
    fireEvent.change(field, { target: { value: "Note for " + family } });
  }
  fireEvent.click(screen.getAllByRole("button", { name: "Review family" })[0]);
  await screen.findByLabelText(/Family Four/);
  expect(screen.queryByLabelText(/Family One/)).toBeNull();
  expect((screen.getByLabelText(/Family Two/) as HTMLInputElement).value).toBe("Note for Two");
  expect((screen.getByLabelText(/Family Four/) as HTMLInputElement).value).toBe("");
});

it("reports an incomplete list without exposing a parent or allowing confirmation", async () => {
  api.read.mockRejectedValueOnce(new Error("Private family"));
  render(<FamilyReviews school="school" onChanged={vi.fn()} />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/Could not load family reviews/);
  expect(screen.queryByText(/Private family/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Review family" })).toBeNull();
});

it("does not invite confirmation of a parent outside this school", async () => {
  api.read.mockResolvedValueOnce([{ ...row, student_name: "Former student", parent_id: null, parent_name: null }]);
  render(<FamilyReviews school="school" onChanged={vi.fn()} />);
  await screen.findByText(/Former student/);
  expect(screen.queryByRole("button", { name: "Review family" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});
