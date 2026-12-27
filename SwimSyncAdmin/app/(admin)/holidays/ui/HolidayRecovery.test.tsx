import { beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HolidaysPage from "../page";

const { review, recover, classes, load, legacy, levels } = vi.hoisted(() => ({
  review: vi.fn(), classes: vi.fn(), recover: vi.fn(), load: vi.fn(), legacy: vi.fn(),
  levels: { operations: "edit", billing: "edit", packages: "view" },
}));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: true, review }) }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ perms: { levels } }) }));
vi.mock("../dao/holidays.repo", () => ({
  myTenantId: async () => "school",
  fetchHolidayPage: load,
  fetchHolidayChoices: vi.fn(),
  deleteHoliday: async () => ({ code: "HD001", error: "Press Restore first." }),
  markDayHoliday: legacy,
  restoreDayHoliday: legacy,
  fetchHolidayRecovery: recover,
  fetchHolidayClasses: classes,
}));

const date = "2026-12-13";
const holiday = { id: "day", holiday_date: date, name: "Closure", void_count: 2 };
const first = {
  child: "Former student", title: "Swim club", class_id: "group", lesson_session_id: "session",
  student_id: "child-abcd5678", previous_status: "present",
};
const second = { ...first, student_id: "child-abcd4321", previous_status: null };
const cancelled = { confirmed: false, code: null, error: null, packageId: null };
const refused = { ...cancelled, error: "The whole day cannot be restored.", code: "HD004" };
const confirmed = { ...cancelled, confirmed: true };

beforeEach(() => {
  vi.resetAllMocks();
  levels.billing = "edit";
  legacy.mockResolvedValue({ error: "Unexpected legacy write." });
  load.mockResolvedValue({
    rows: [holiday, { ...holiday, id: "other", holiday_date: "2026-12-20", void_count: 0 }],
    total: 2, scopeTotal: 2, offset: 0, revision: "a".repeat(64),
  });
});

async function click(name: string) {
  const button = await screen.findByRole("button", { name });
  await act(async () => { fireEvent.click(button); });
}

it("reviews void and restore for their dates and refreshes only after confirmation", async () => {
  review.mockResolvedValueOnce(cancelled).mockResolvedValueOnce(confirmed);
  render(<HolidaysPage />);
  await click("Void lessons");
  await waitFor(() => expect(review).toHaveBeenCalledWith("void", { date: "2026-12-20" }));
  expect(load).toHaveBeenCalledTimes(1);
  await click("Restore");
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(review).toHaveBeenCalledWith("restore", { date });
  expect(legacy).not.toHaveBeenCalled();
});

it("keeps a refused restore intact and reviews one identified correction with a reason", async () => {
  review.mockResolvedValueOnce(refused).mockResolvedValueOnce(cancelled)
    .mockResolvedValueOnce({ ...cancelled, code: "PV002", error: "Reload and review again." })
    .mockResolvedValueOnce(confirmed);
  recover.mockResolvedValueOnce([first, second]).mockResolvedValueOnce([first]);
  render(<HolidaysPage />);
  await click("Restore");
  const student = await screen.findByLabelText("Lesson");
  expect(recover).toHaveBeenCalledWith("school", date);
  expect(screen.getByRole("option", { name: /Former student abcd5678.*Swim club/ })).toBeTruthy();
  const other = screen.getByRole("option", { name: /Former student abcd4321.*Swim club/ }) as HTMLOptionElement;
  fireEvent.change(student, { target: { value: other.value } });
  expect(screen.getByText(/No saved mark/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "present" } });
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "  " } });
  await click("Review correction");
  expect(review).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "  Coach verified  " } });
  await click("Review correction");
  await waitFor(() => expect(review).toHaveBeenLastCalledWith("correct", {
    session: "session", student: second.student_id, status: "present", reason: "Coach verified",
  }));
  expect(screen.getByLabelText("Reason")).toHaveProperty("value", "  Coach verified  ");
  await click("Review correction");
  await screen.findByText("Reload and review again.");
  expect(load).toHaveBeenCalledTimes(1);
  await click("Review correction");
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(recover).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("option", { name: /abcd4321/ })).toBeNull();
  expect(screen.getByLabelText("Reason")).toHaveProperty("value", "");
  expect(legacy).not.toHaveBeenCalled();
});

it("keeps trial marks out of recovery and links to the selected lesson roster for trial corrections", async () => {
  review.mockResolvedValueOnce(refused);
  recover.mockResolvedValueOnce([first, { ...second, class_id: "trial-group", lesson_session_id: "trial-lesson", previous_status: "trial_paid" }]);
  render(<HolidaysPage />);
  await click("Restore");
  const marks = () => Array.from((screen.getByLabelText("Attendance") as HTMLSelectElement).options, option => option.value);
  const roster = () => screen.getByRole("link", { name: /correct a trial/i }).getAttribute("href");
  expect(marks()).toEqual(["", "present", "absent", "cancelled_rain", "cancelled_coach"]);
  expect(roster()).toBe("/lessons/group/2026-12-13");
  const other = screen.getByRole("option", { name: /abcd4321/ }) as HTMLOptionElement;
  fireEvent.change(screen.getByLabelText("Lesson"), { target: { value: other.value } });
  expect(screen.getByText("Previous mark · Trial (Paid)")).toBeTruthy();
  expect(roster()).toBe("/lessons/trial-group/2026-12-13");
  expect(marks()).toEqual(["", "present", "absent", "cancelled_rain", "cancelled_coach"]);
  expect(review).toHaveBeenCalledTimes(1);
});

it("does not read individual cases without Billing edit access", async () => {
  levels.billing = "view";
  review.mockResolvedValue(refused);
  render(<HolidaysPage />);
  await click("Restore");
  await screen.findByText(/Billing edit access/);
  expect(recover).not.toHaveBeenCalled();
  expect(legacy).not.toHaveBeenCalled();
});

it("clears the previous child's reason even if the list size stays the same, and links to follow-up after the final correction", async () => {
  review.mockResolvedValueOnce(refused).mockResolvedValue(confirmed);
  recover.mockResolvedValueOnce([first]).mockResolvedValueOnce([second]).mockResolvedValueOnce([]);
  render(<HolidaysPage />);
  await click("Restore");
  for (const reason of ["Coach verified", "Checked the register"]) {
    expect(await screen.findByLabelText("Reason")).toHaveProperty("value", "");
    fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "present" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: reason } });
    await click("Review correction");
  }
  await waitFor(() => expect(screen.queryByLabelText("Lesson")).toBeNull());
  expect(screen.getByRole("link", { name: "Monthly invoices" }).getAttribute("href")).toBe("/invoices");
});

it("shows failed recovery reads without offering a correction or using legacy writes", async () => {
  review.mockResolvedValue(refused);
  recover.mockRejectedValue(new Error("offline"));
  render(<HolidaysPage />);
  await click("Restore");
  await screen.findByText(/Could not load individual lessons/);
  expect(screen.queryByLabelText("Reason")).toBeNull();
  expect(legacy).not.toHaveBeenCalled();
});

it("distinguishes namesakes in one class and the same child in two identically named classes", async () => {
  const named = { ...first, child: "Kai", lesson_session_id: "lesson-aaaa1234" };
  const other = { ...named, class_id: "second-group", lesson_session_id: "lesson-bbbb1234" };
  review.mockResolvedValueOnce(refused).mockResolvedValueOnce(cancelled);
  recover.mockResolvedValueOnce([named, { ...second, child: "Kai", lesson_session_id: named.lesson_session_id }, other]);
  render(<HolidaysPage />);
  await click("Restore");
  const choice = screen.getByRole("option", { name: /Kai abcd5678.*Swim club.*bbbb1234/ }) as HTMLOptionElement;
  expect(screen.getByRole("option", { name: /Kai abcd4321.*Swim club/ })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Lesson"), { target: { value: choice.value } });
  fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "absent" } });
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Checked register" } });
  await click("Review correction");
  expect(review).toHaveBeenLastCalledWith("correct", {
    student: named.student_id, session: other.lesson_session_id, status: "absent", reason: "Checked register",
  });
});

it.each<[string, RegExp, string | null]>([
  ["42501", /Operations, Billing and Packages edit access/, null],
  ["CN001", /More actions.*Void/, "/credit-notes"],
  ["CN002", /already billed or written off/, "/invoices"],
])("gives correction-specific guidance for %s and clears it on a different lesson", async (code, guidance, path) => {
  review.mockResolvedValueOnce(refused).mockResolvedValueOnce({ ...cancelled, code, error: "Review refused." });
  recover.mockResolvedValueOnce([first, second]);
  render(<HolidaysPage />);
  await click("Restore");
  fireEvent.change(screen.getByLabelText("Attendance"), { target: { value: "present" } });
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Coach verified" } });
  await click("Review correction");
  expect(review).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("alert").textContent).toMatch(guidance);
  if (path) expect(screen.getByRole("link", { name: path === "/credit-notes" ? "Credit notes" : "Monthly invoices" })
    .getAttribute("href")).toBe(path);
  expect(screen.getByLabelText("Reason")).toHaveProperty("value", "Coach verified");
  const other = screen.getByRole("option", { name: /abcd4321/ }) as HTMLOptionElement;
  fireEvent.change(screen.getByLabelText("Lesson"), { target: { value: other.value } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(legacy).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(1);
});

const nine = { id: "group", title: "Swim club", starts: "09:00:00", location: "Pool", coach: "Lee", can_void: true, can_restore: true };
const eleven = { ...nine, id: "other", starts: "11:00:00", can_restore: false };

async function choose() {
  classes.mockResolvedValue([nine, eleven]);
  render(<HolidaysPage />);
  fireEvent.click((await screen.findAllByRole("button", { name: "Choose classes" }))[0]);
  await screen.findByText(/09:00/);
}

it("reviews only checked classes even on a partially voided day", async () => {
  review.mockResolvedValue(confirmed);
  await choose();
  expect(classes).toHaveBeenCalledWith("school", date);
  expect(screen.getByRole("button", { name: "Review changes" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox", { name: /11:00.*Swim club.*Pool.*Lee/ }));
  await click("Review changes");
  expect(review).toHaveBeenCalledWith("void", { date, classes: ["other"] });
  expect(legacy).not.toHaveBeenCalled();
  expect(await screen.findByText(/selected class/)).toBeTruthy();
});

it("resets selection on switching actions and limits individual recovery to the chosen class", async () => {
  review.mockResolvedValue(refused);
  recover.mockResolvedValue([first, { ...second, class_id: "other" }]);
  await choose();
  fireEvent.click(screen.getByRole("checkbox", { name: /11:00/ }));
  fireEvent.click(screen.getByLabelText("Restore classes"));
  expect(screen.queryByText(/11:00/)).toBeNull();
  expect(screen.getByRole("button", { name: "Review changes" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox", { name: /09:00/ }));
  await click("Review changes");
  expect(review).toHaveBeenCalledWith("restore", { date, classes: ["group"] });
  expect(await screen.findByRole("option", { name: /abcd5678/ })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /abcd4321/ })).toBeNull();
});

it("explains refused class restoration to Operations staff", async () => {
  levels.billing = "view";
  review.mockResolvedValue(refused);
  await choose();
  fireEvent.click(screen.getByLabelText("Restore classes"));
  fireEvent.click(screen.getByRole("checkbox", { name: /09:00/ }));
  await click("Review changes");
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringMatching(/selected classes.*Billing edit/));
  expect(recover).not.toHaveBeenCalled();
});

it("tells an admin how to restore a class without marks before removing a date", async () => {
  render(<HolidaysPage />);
  fireEvent.click((await screen.findAllByRole("button", { name: "More actions" }))[1]);
  fireEvent.click(await screen.findByText("Remove"));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringMatching(/Choose classes.*Restore classes/));
});

it("explains zero marks and a sealed class with nothing to correct", async () => {
  review.mockResolvedValue(refused);
  recover.mockResolvedValue([]);
  render(<HolidaysPage />);
  expect(screen.getByText(/Classes can be closed without attendance marks/)).toBeTruthy();
  await click("Restore");
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringMatching(/closed month.*on record/));
});

it("shows accurate counts without offering unavailable actions to a viewer", async () => {
  levels.operations = "view";
  try {
    render(<HolidaysPage />);
    expect(await screen.findByText("No holiday marks")).toBeTruthy();
    expect(screen.getByText("2 holiday marks")).toBeTruthy();
    expect(screen.queryByText(/Choose classes/)).toBeNull();
    expect(screen.getByText(/ask an administrator to check closures/i)).toBeTruthy();
  } finally {
    levels.operations = "edit";
  }
});
