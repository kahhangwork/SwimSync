import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { dayOfWeekOf, todayInSg } from "@/lib/lessonDates";
import LessonPage from "./page";

const date = todayInSg();
let picker: Mock;
let reads: Mock;
let assign: Mock;
let remove: Mock;
let cancel: Mock;
let book: Mock;
const ok = (data: unknown) => ({ data, error: null });

vi.mock("next/navigation", () => ({ useParams: () => ({ classId: "class", date }) }));
vi.mock("./domain/useLessonNav", () => ({ useLessonNav: () => ({ leaveOpen: false }) }));
vi.mock("./ui/LessonNavStrip", () => ({ LessonNavStrip: () => null }));
vi.mock("./dao/lessonDetail.save", () => ({ supabaseSaveDeps: () => { throw new Error("Unexpected attendance write"); } }));
vi.mock("./dao/lessonDetail.repo", () => ({
  loadLessonReads: (...args: unknown[]) => reads(...args),
  fetchMarkableFloor: async () => null,
  loadSessionReads: async () => [
    ok([{ student_id: "guest", status: "present" }]),
    ok([{ id: "original", coach_id: "cover", lesson_session_id: "session" }]),
    ok([]),
  ],
  loadStudentPicker: () => picker(),
  deleteSessionCoach: (...args: unknown[]) => remove(...args),
}));
vi.mock("./dao/lessonDetail.rpc", () => ({
  assignSessionCoach: (...args: unknown[]) => assign(...args),
  cancelTrialBooking: (...args: unknown[]) => cancel(...args),
  bookMakeup: (...args: unknown[]) => book(...args),
  bookTrial: (...args: unknown[]) => book(...args),
}));

beforeEach(() => {
  picker = vi.fn().mockResolvedValue(ok([{ id: "new", is_active: true, full_name: "New", student_class_enrolments: [] }]));
  assign = vi.fn();
  remove = vi.fn();
  cancel = vi.fn();
  book = vi.fn();
  reads = vi.fn().mockResolvedValue([
    ok({ session: { user: { id: "operator" } } }),
    ok({ id: "class", category_id: "group", coach_id: "regular", day_of_week: dayOfWeekOf(date), title: "Morning",
      start_time: "09:00", end_time: "10:00", is_active: true }),
    ok({ id: "session" }),
    ok([{ id: "other", profiles: { full_name: "Replacement" } }]), ok([]),
    ok([{ id: "booking", student_id: "guest", students: { full_name: "Guest" } }]),
    ok([]), ok([]), ok([]), ok(null),
  ]);
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

function expectLocked(locked: boolean) {
  const controls = [
    button("Absent"), screen.getByLabelText("Set all to"), button("Cancel booking"),
    button(/Book a trial/), button(/Book a make-up/), screen.getByLabelText("Substitute coach"),
    button(/Remove substitute/),
  ];
  for (const control of controls) expect(control.matches(":disabled")).toBe(locked);
}

it.each(["assign", "remove", "cancel", "book"] as const)("locks the lesson during %s and unlocks after settlement", async action => {
  const rpc = { assign, remove, cancel, book }[action];
  let settle!: (result: unknown) => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { settle = resolve; }));
  render(<LessonPage />);
  await screen.findByTestId("roster-row");
  expectLocked(false);
  if (action === "assign") {
    change("Substitute coach", "other");
    click("Assign");
    expect(assign).toHaveBeenCalledWith("class", date, "other");
  } else if (action === "remove") {
    click(/Remove substitute/);
    expect(remove).toHaveBeenCalledWith("original");
  } else if (action === "cancel") {
    click("Cancel booking");
    expect(cancel).toHaveBeenCalledWith("booking");
  } else {
    click(/Book a trial/);
    change("Trial child", "new");
    click("Book");
    expect(book).toHaveBeenCalledWith("class", date, "new");
    click("Dismiss");
    expect(screen.getByLabelText("Trial child").matches(":disabled")).toBe(true);
  }
  expectLocked(true);
  expect(reads).toHaveBeenCalledTimes(1);
  const failed = action === "remove" || action === "cancel";
  await act(async () => { settle({ error: failed ? { message: "declined" } : null }); });
  if (failed) await screen.findByText(/declined/);
  await waitFor(() => expect(reads).toHaveBeenCalledTimes(failed ? 1 : 2));
  await screen.findByTestId("roster-row");
  expectLocked(false);
  click("Absent");
  expect(button("Absent").getAttribute("aria-pressed")).toBe("true");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("keeps booking refusals visible after an attempted dismissal", async () => {
  let settle!: (result: unknown) => void;
  book.mockReturnValueOnce(new Promise(resolve => { settle = resolve; }));
  render(<LessonPage />);
  await screen.findByTestId("roster-row");
  click(/Book a trial/);
  change("Trial child", "new");
  click("Book");
  click("Cancel");
  click("Dismiss");
  await act(async () => { settle({ error: { message: "Booking declined" } }); });
  expect(screen.getByText("Booking declined")).toBeTruthy();
  click("Dismiss");
  expect(screen.queryByLabelText("Trial child")).toBeNull();
  expectLocked(false);
});

it.each([
  ["Late", "group", [["Early", "early"], ["Late", "late"]]],
  ["Early", "group", [["Early · Mon 7:00 AM", "early"], ["Early · Mon 1:00 PM", "late"]]],
  ["Early", "other", [["Early", "early"]]],
] as const)("asks for the exact home with a second class named %s in %s", async (title, category, options) => {
  const home = (id: string, title: string, category_id: string, start_time: string) => ({
    is_active: true, classes: { id, title, category_id, start_time, day_of_week: "monday" },
  });
  picker.mockResolvedValue(ok([{ id: "kid", full_name: "Child A", is_active: true, student_class_enrolments: [
    home("late", title, category, "13:00"), home("early", "Early", "group", "07:00"),
  ] }]));
  book.mockResolvedValue(ok(null));
  render(<LessonPage />);
  await screen.findByTestId("roster-row");
  click(/Book a make-up/);
  await screen.findByRole("option", { name: /Child A/ });
  change("Child", "kid");
  const label = "Which class does this make-up replace";
  const select = screen.getByLabelText<HTMLSelectElement>(label);
  expect(Array.from(select.options, o => [o.text, o.value])).toEqual([[label + "?", ""], ...options]);
  click("Book");
  expect(book).not.toHaveBeenCalled();
  expect(screen.getByText("Choose which class this make-up replaces.")).toBeTruthy();
  const chosen = options[options.length - 1][1];
  change(label, chosen);
  await act(async () => { click("Book"); });
  expect(book).toHaveBeenCalledWith("class", date, "kid", chosen);
});
