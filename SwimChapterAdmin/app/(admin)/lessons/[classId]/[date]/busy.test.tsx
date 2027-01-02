import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { addDays } from "@/lib/calendarLessons";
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

const { access } = vi.hoisted(() => ({ access: { operations: "edit" } }));
let told: Mock;
let untell: Mock;
let notices: Mock;
let marksNow: Mock;
const MARKED_AT = "2026-12-01T10:20:00+08:00";
let guestsNow: Mock;
let writes: Mock;
let savedMark: string;
let floor: string | null;
let lessonDay: string;
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ perms: { levels: access } }) }));
vi.mock("./domain/useMissedLessons", () => ({ useMissedLessons: () => ({ charging: false, decisions: new Map(), failed: false, asking: null }) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ classId: "class", date: lessonDay }) }));
vi.mock("./domain/useLessonNav", () => ({ useLessonNav: () => ({ leaveOpen: false }) }));
vi.mock("./ui/LessonNavStrip", () => ({ LessonNavStrip: () => null }));
vi.mock("./dao/lessonDetail.save", () => ({ supabaseSaveDeps: () => writes() }));
vi.mock("./dao/lessonDetail.repo", () => ({
  loadLessonReads: (...args: unknown[]) => reads(...args),
  fetchMarkableFloor: async () => floor,
  loadSessionReads: async () => [
    ok([{ student_id: "guest", status: savedMark, marked_at: MARKED_AT, marker: null }]),
    ok([{ id: "original", coach_id: "cover", lesson_session_id: "session" }]),
    ok([]),
  ],
  loadStudentPicker: () => picker(),
  loadGuestsNow: (...args: unknown[]) => guestsNow(...args),
  loadMarksNow: (...args: unknown[]) => marksNow(...args),
  loadAbsenceNotices: (...args: unknown[]) => notices(...args),
  deleteSessionCoach: (...args: unknown[]) => remove(...args),
}));
vi.mock("./dao/lessonDetail.rpc", () => ({
  assignSessionCoach: (...args: unknown[]) => assign(...args),
  recordAbsenceNotice: (...args: unknown[]) => told(...args),
  withdrawAbsenceNotice: (...args: unknown[]) => untell(...args),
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
  access.operations = "edit";
  told = vi.fn();
  untell = vi.fn();
  notices = vi.fn();
  guestsNow = vi.fn(async () => new Set(["booking"]));
  marksNow = vi.fn(async () => ok([{ student_id: "guest", status: savedMark, marked_at: MARKED_AT, marked_by: "operator", marker: null }]));
  savedMark = "present";
  floor = null;
  lessonDay = date;
  writes = vi.fn(() => { throw new Error("Unexpected attendance write"); });
  reads = vi.fn().mockResolvedValue([
    ok({ session: { user: { id: "operator" } } }),
    ok({ id: "class", category_id: "group", coach_id: "regular", day_of_week: dayOfWeekOf(date), title: "Morning",
      start_time: "09:00", end_time: "10:00", is_active: true }),
    ok({ id: "session" }),
    ok([{ id: "other", profiles: { full_name: "Replacement" } }]), ok([]),
    ok([{ id: "booking", student_id: "guest", students: { full_name: "Guest" } }]),
    ok([]), ok([]), ok([]), ok(null), ok([]),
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

it("the page passes each saved mark's time to its details", async () => {
  render(<LessonPage />);
  await screen.findByTestId("roster-row");
  click("Details: mark for Guest");
  expect(screen.getByText("First marked 1 Dec, 10:20 AM")).toBeTruthy();
});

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

const kid = (n: string) => ({ student_id: n, enrolled_at: "2026-01-01T00:00:00+08:00", unenrolled_at: null, students: { full_name: n } });
const note = (n: string) => ({ id: "note-" + n, student_id: n, received_at: "2026-12-01T09:00:00+08:00" });
const saveNow = () => act(async () => { fireEvent.click(screen.getByTestId("save-attendance")); });
type Sent = { student_id: string; status: string; screen_saw: { status: string | null; notice?: string | null } };
function allowWrites() {
  const accepted: string[] = [];
  writes = vi.fn(() => ({
    findSession: async () => ({ id: "session" }),
    upsertAttendance: async (rows: Sent[]) => {
      const saved = new Map(((await marksNow()).data as Sent[]).map((m) => [m.student_id, m.status]));
      const messages = new Map((((await notices())?.data ?? []) as { id: string; student_id: string }[]).map((n) => [n.student_id, n.id]));
      for (const { student_id, status, screen_saw } of rows) {
        const now = saved.get(student_id) ?? null;
        if (now === null && student_id === "guest" && !(await guestsNow()).has("booking")) return { error: { code: "TR003", message: "Guest: this booking was cancelled." } };
        if (now === null && "notice" in screen_saw && (messages.get(student_id) ?? null) !== screen_saw.notice) return { error: { code: "AN001", message: "database" } };
        if (now === null && screen_saw.status !== null) return { error: { code: "AN002", message: "database" } };
        if (now !== null && now !== screen_saw.status && now !== status) return { error: { code: "AN002", message: "database" } };
      }
      accepted.push(...rows.map((r) => `${r.student_id}:${r.status}`));
      return { error: null };
    },
    insertAudit: async () => ({ error: null }),
    notifyCreditNote: async () => {},
  }));
  return () => accepted;
}
async function openLesson({ told: children = [] as string[], marked = true } = {}) {
  const lesson = await reads();
  reads.mockResolvedValue(lesson.with(4, ok([kid("Ava"), kid("Ben")])).with(10, ok(children.map(note))).with(2, ok(marked ? { id: "session" } : null)));
  render(<LessonPage />);
  await screen.findAllByTestId("roster-row");
}
const row = (n: string) => within(screen.getAllByTestId("roster-row").find((r) => r.dataset.student === n)!);
const pressed = (n: string) => row(n).queryAllByRole("button", { pressed: true }).map((b) => b.textContent);

it("fills in Absent for a parent's message, marks nobody else, and does not count as unsaved work", async () => {
  await openLesson({ told: ["Ava"] });
  expect(pressed("Ava")).toEqual(["Absent"]);
  expect(pressed("Ben")).toEqual([]);
  expect(row("Ava").getByText("Parent informed").getAttribute("title")).toMatch(/^Received 1 Dec, 9:00\sam$/i);
  expect(screen.queryByText("Unsaved changes")).toBeNull();
  expect(screen.getByText(/Absent is filled in because the parent informed you/)).toBeTruthy();
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", false);
  expect(button(/Book a trial/)).toHaveProperty("disabled", false);
});

it("never replaces a saved mark, and offers no way to record a message on it", async () => {
  await openLesson({ told: ["guest"] });
  expect(pressed("guest")).toEqual(["Present"]);
  expect(row("guest").getByText("Parent informed")).toBeTruthy();
  expect(row("guest").queryByRole("button", { name: /arent informed:/ })).toBeNull();
  expect(screen.getByTestId("save-attendance")).toHaveProperty("disabled", true);
});

it("records a message without losing marks already chosen", async () => {
  await openLesson();
  fireEvent.click(row("Ben").getByRole("button", { name: "Present" }));
  told.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ava")]));
  await act(async () => click("Parent informed: Ava"));
  expect(told.mock.calls).toEqual([["Ava", "class", date]]);
  expect(pressed("Ava")).toEqual(["Absent"]);
  expect(pressed("Ben")).toEqual(["Present"]);
  expect(reads).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Saved. The coach and the parent can see it.")).toBeTruthy();
});

it("takes back that message by its own id, and clears the Absent it filled in", async () => {
  await openLesson({ told: ["Ava", "Ben"] });
  untell.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ben")]));
  await act(async () => click("Undo parent informed: Ava"));
  expect(untell.mock.calls).toEqual([["note-Ava"]]);
  expect(pressed("Ava")).toEqual([]);
  expect(pressed("Ben")).toEqual(["Absent"]);
});

it("says why a message was refused, and shows what is true now", async () => {
  await openLesson({ told: ["Ava"] });
  untell.mockResolvedValue({ error: { code: "P0001", message: "this was already taken back" } });
  notices.mockResolvedValue(ok([]));
  await act(async () => click("Undo parent informed: Ava"));
  expect(screen.getByTestId("save-message").textContent).toBe("Not saved: this was already taken back.");
  expect(row("Ava").queryByText("Parent informed", { selector: "span" })).toBeNull();
});

it("shows a role with only Operations view the label and no button", async () => {
  access.operations = "view";
  await openLesson({ told: ["Ava"] });
  expect(row("Ava").getByText("Parent informed")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /arent informed:/ })).toBeNull();
});

it("leaves the filled-in Absent alone when everyone else is set to Present, unless the child came", async () => {
  await openLesson({ told: ["Ava", "Ben"] });
  fireEvent.click(row("Ben").getByRole("button", { name: "Present" }));
  change("Set all to", "present");
  expect(pressed("Ava")).toEqual(["Absent"]);
  expect(pressed("Ben")).toEqual(["Present"]);
  change("Set all to", "cancelled_rain");
  expect(pressed("Ava")).toEqual(["Cancelled", "Rain"]);
  change("Set all to", "present");
  expect(pressed("Ava")).toEqual(["Absent"]);
});

it("saves nothing when the message behind a filled-in Absent was taken back, and the next save works", async () => {
  await openLesson({ told: ["Ava", "Ben"] });
  notices.mockResolvedValue(ok([note("Ben")]));
  const written = allowWrites();
  await saveNow();
  expect(written()).toEqual([]);
  expect(notices).toHaveBeenCalledWith("class", date);
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. The message about Ava was taken back. Check the marks, then save again.");
  await saveNow();
  expect(written()).toEqual(["Ben:absent"]);
});

it.each([
  ["Olive Owner", "someone"],
  ["You", "operator"],
])("shows marks %s made while the page was open, writes nothing over them, and the next save works", async (who, by) => {
  await openLesson({ told: ["Ava"], marked: false });
  change("Set all to", "present");
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  notices.mockResolvedValue(ok([note("Ava")]));
  marksNow.mockResolvedValue(ok([{ student_id: "Ava", status: "absent", marked_at: MARKED_AT, marked_by: "first", marker: { full_name: "First Marker" }, last_edited_by: by, editor: { full_name: "Olive Owner" } }]));
  const written = allowWrites();
  await saveNow();
  expect(written()).toEqual([]);
  expect(marksNow).toHaveBeenCalledWith("session");
  expect(screen.getByTestId("save-message").textContent).toBe(`Nothing was saved. ${who} marked Ava while this page was open. The new marks are shown. Check the marks, then save again.`);
  expect([pressed("Ava"), pressed("Ben")]).toEqual([["Absent"], ["Present"]]);
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  await saveNow();
  expect(written().sort()).toEqual(["Ava:present", "Ben:present", "guest:present"]);
});

it("takes a child whose booking was cancelled off the list, keeps the other marks, and the next save works", async () => {
  await openLesson({ marked: false });
  change("Set all to", "present");
  fireEvent.click(row("Ava").getByRole("button", { name: "Absent" }));
  guestsNow.mockResolvedValue(new Set());
  marksNow.mockResolvedValue(ok([]));
  notices.mockResolvedValue(ok([]));
  const written = allowWrites();
  await saveNow();
  expect(written()).toEqual([]);
  expect(guestsNow).toHaveBeenCalledWith("class", date);
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. Guest is off the list, because the booking was cancelled. Check the marks, then save again.");
  expect(screen.getAllByTestId("roster-row").map((r) => r.dataset.student)).toEqual(["Ava", "Ben"]);
  expect([pressed("Ava"), pressed("Ben")]).toEqual([["Absent"], ["Present"]]);
  await saveNow();
  expect(written().sort()).toEqual(["Ava:absent", "Ben:present"]);
});

it("says a booking was cancelled even when a parent's message is what stopped the save", async () => {
  await openLesson({ marked: false });
  change("Set all to", "present");
  guestsNow.mockResolvedValue(new Set());
  marksNow.mockResolvedValue(ok([]));
  notices.mockResolvedValue(ok([note("Ava")]));
  allowWrites();
  await saveNow();
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. Guest is off the list, because the booking was cancelled. The school has just been told that Ava can’t come, so Absent is filled in. Check the marks, then save again.");
});

const STATUS_OF: Record<string, string> = {
  Present: "present", Absent: "absent", "Cancelled,Rain": "cancelled_rain", "Cancelled,Coach": "cancelled_coach", "": "none",
};
const shownNow = () => Object.fromEntries(screen.getAllByTestId("roster-row").map((r) => [r.dataset.student!, STATUS_OF[pressed(r.dataset.student!).join()]]));
const mark = (student_id: string, status: string) => ({ student_id, status, marked_at: MARKED_AT, marked_by: "someone", marker: { full_name: "Olive Owner" } });

it.each<[string, { told?: string[]; marked?: boolean }, string[], { notes?: object[]; marks?: object[]; guests?: string[] }, RegExp, Record<string, string>]>([
  ["Present over a message, taken back, and a new one sent", { told: ["Ava"], marked: false }, ["all:present", "Ava:Present"], { notes: [{ ...note("Ava"), id: "note-2" }] }, /told that Ava can’t come, so Absent is filled in/, { Ava: "absent", Ben: "present", guest: "present" }],
  ["everyone set to rained out, and a mark by someone else", { marked: false }, ["all:present", "all:cancelled_rain"], { marks: [mark("Ben", "present")] }, /Olive Owner marked Ben/, { Ava: "cancelled_rain", Ben: "present", guest: "cancelled_rain" }],
  ["everyone set to rained out, and a message", { marked: false }, ["all:cancelled_rain"], { notes: [note("Ben")] }, /told that Ben can’t come, so Absent is filled in/, { Ava: "cancelled_rain", Ben: "absent", guest: "cancelled_rain" }],
  ["a chosen Absent, and a message", { marked: false }, ["all:absent"], { notes: [note("Ben")] }, /told that Ben can’t come\. Check/, { Ava: "absent", Ben: "absent", guest: "absent" }],
  ["a saved mark removed from a child whose parent sent a message", { told: ["guest"] }, ["all:present", "guest:Cancelled"], { marks: [] }, /mark for Guest was removed\..*Guest can’t come, so Absent is filled in/, { Ava: "present", Ben: "present", guest: "absent" }],
  ["a booking cancelled", { marked: false }, ["all:present"], { guests: [] }, /Guest/, { Ava: "present", Ben: "present" }],
])("what the page shows after a refusal is what the next save leaves: %s", async (_name, setup, taps, changed, says, expected) => {
  await openLesson(setup);
  for (const tap of taps) {
    const [who, what] = tap.split(":");
    if (who === "all") change("Set all to", what);
    else fireEvent.click(row(who).getByRole("button", { name: what }));
  }
  notices.mockResolvedValue(ok(changed.notes ?? (setup.told ?? []).map(note)));
  marksNow.mockResolvedValue(ok(changed.marks ?? (setup.marked === false ? [] : [mark("guest", "present")])));
  if (changed.guests) guestsNow.mockResolvedValue(new Set(changed.guests));
  const written = allowWrites();
  await saveNow();
  expect(written()).toEqual([]);
  expect(screen.getByTestId("save-message").textContent).toMatch(says);
  const shown = shownNow();
  const already = Object.fromEntries(((await marksNow()).data as Sent[]).map((m) => [m.student_id, m.status]));
  await saveNow();
  expect([shown, { ...already, ...Object.fromEntries(written().map((w) => w.split(":"))) }]).toEqual([expected, expected]);
});

it("names every child a message filled in Absent for, also one with no mark yet", async () => {
  await openLesson({ marked: false });
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  notices.mockResolvedValue(ok([note("Ava"), note("Ben")]));
  marksNow.mockResolvedValue(ok([]));
  const written = allowWrites();
  await saveNow();
  expect([pressed("Ava"), pressed("Ben"), pressed("guest")]).toEqual([["Absent"], ["Absent"], []]);
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. The school has just been told that Ava, Ben can’t come, so Absent is filled in. Check the marks, then save again.");
  await saveNow();
  expect(written().sort()).toEqual(["Ava:absent", "Ben:absent"]);
});

it("names a child whose filled-in Absent went away while another child's message is recorded", async () => {
  await openLesson({ told: ["Ben"] });
  told.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ava")]));
  await act(async () => click("Parent informed: Ava"));
  expect([pressed("Ava"), pressed("Ben")]).toEqual([["Absent"], []]);
  expect(screen.getByTestId("save-message").textContent).toBe("Saved. The coach and the parent can see it. The message about Ben was also taken back.");
});

it("names the child whose own message is gone when the answer to undoing it was lost", async () => {
  await openLesson({ told: ["Ava"] });
  untell.mockRejectedValue(new Error("offline"));
  notices.mockResolvedValue(ok([]));
  await act(async () => click("Undo parent informed: Ava"));
  expect(pressed("Ava")).toEqual([]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/^Could not reach the server.* The message about Ava was also taken back\.$/);
});

it("says only that a child is off the list when their holiday mark and then their booking went away", async () => {
  savedMark = "holiday";
  await openLesson({ told: ["guest"] });
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  notices.mockResolvedValue(ok([note("guest"), note("Ava")]));
  marksNow.mockResolvedValue(ok([]));
  guestsNow.mockResolvedValue(new Set());
  allowWrites();
  await saveNow();
  expect(screen.getAllByTestId("roster-row").map((r) => r.dataset.student)).toEqual(["Ava", "Ben"]);
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. Guest is off the list, because the booking was cancelled. The school has just been told that Ava can’t come, so Absent is filled in. Check the marks, then save again.");
});

it("a lesson too old for new marks fills in nothing, and the message does not say it did", async () => {
  floor = date;
  lessonDay = addDays(date, -200);
  await openLesson();
  fireEvent.click(row("guest").getByRole("button", { name: "Absent" }));
  notices.mockResolvedValue(ok([note("Ben")]));
  marksNow.mockResolvedValue(ok([mark("guest", "cancelled_rain")]));
  allowWrites();
  await saveNow();
  expect([pressed("Ben"), pressed("guest")]).toEqual([[], ["Cancelled", "Rain"]]);
  expect(screen.getByTestId("save-message").textContent).toBe("Nothing was saved. Olive Owner marked Guest while this page was open. The new marks are shown. The school has just been told that Ben can’t come. Check the marks, then save again.");
  told.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ben"), note("Ava")]));
  await act(async () => click("Undo parent informed: Ben"));
  expect(pressed("Ava")).toEqual([]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/also just told that Ava can’t come\.$/);
});

it("changes nothing on the page when only part of it could be read again after a refusal", async () => {
  await openLesson({ marked: false });
  change("Set all to", "present");
  notices.mockResolvedValue(ok([note("Ava"), note("Ben")]));
  marksNow.mockResolvedValue({ data: null, error: { message: "offline" } });
  writes = vi.fn(() => ({ findSession: async () => ({ id: "session" }), upsertAttendance: async () => ({ error: { code: "AN001", message: "Ava can’t come." } }) }));
  await saveNow();
  expect(screen.getByTestId("save-message").textContent).toBe("Ava can’t come. This page could not update, so reload it first.");
  expect([pressed("Ava"), pressed("Ben")]).toEqual([["Present"], ["Present"]]);
});

it("a message sent again while another child's is recorded fills in Absent over Present, and says so", async () => {
  await openLesson({ told: ["Ben"] });
  fireEvent.click(row("Ben").getByRole("button", { name: "Present" }));
  told.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ava"), { ...note("Ben"), id: "note-2" }]));
  await act(async () => click("Parent informed: Ava"));
  expect(pressed("Ben")).toEqual(["Absent"]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/also just told that Ben can.t come, so Absent is filled in/);
});

it("forgets a filled-in Absent after Set all to Present once the message is taken back", async () => {
  await openLesson({ told: ["Ava"] });
  change("Set all to", "present");
  notices.mockResolvedValue(ok([]));
  allowWrites();
  await saveNow();
  expect(pressed("Ava")).toEqual([]);
  expect(pressed("Ben")).toEqual(["Present"]);
});

it("leaves the saved mark of an informed child alone when everyone else is set to Present", async () => {
  const lesson = await reads();
  savedMark = "trial_paid";
  reads.mockResolvedValue(lesson.with(4, ok([kid("Ava")])).with(10, ok([note("guest")])));
  render(<LessonPage />);
  await screen.findAllByTestId("roster-row");
  const before = pressed("guest");
  change("Set all to", "present");
  expect(before.join()).toContain("Trial");
  expect(pressed("guest")).toEqual(before);
  expect(pressed("Ava")).toEqual(["Present"]);
});

it("stops for messages that changed after the page opened, names each, and fills in Absent over an unsaved Present", async () => {
  await openLesson({ told: ["Ava"] });
  change("Set all to", "present");
  notices.mockResolvedValue(ok([note("Ben")]));
  const written = allowWrites();
  await saveNow();
  expect(written()).toEqual([]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/message about Ava was taken back.*just been told that Ben can.t come/);
  expect([pressed("Ava"), pressed("Ben")]).toEqual([[], ["Absent"]]);
  await saveNow();
  expect(written()).toEqual(["Ben:absent"]);
});

it("fills in Absent for a message that arrives while another child's is recorded", async () => {
  await openLesson();
  change("Set all to", "present");
  told.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ava"), note("Ben")]));
  fireEvent.click(row("Ava").getByRole("button", { name: "Undo mark for Ava" }));
  await act(async () => click("Parent informed: Ava"));
  expect([pressed("Ava"), pressed("Ben")]).toEqual([["Absent"], ["Absent"]]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/also just told that Ben can.t come, so Absent is filled in/);
});

it("still names the child whose mark a new message changed when recording another child's fails", async () => {
  await openLesson();
  change("Set all to", "present");
  told.mockResolvedValue({ error: { message: "no", code: "42501" } });
  notices.mockResolvedValue(ok([note("Ben")]));
  fireEvent.click(row("Ava").getByRole("button", { name: "Undo mark for Ava" }));
  expect(pressed("Ben")).toEqual(["Present"]);
  await act(async () => click("Parent informed: Ava"));
  expect(pressed("Ben")).toEqual(["Absent"]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/^Not saved: no\. The school was also just told that Ben can.t come, so Absent is filled in/);
});

it("names the child being recorded when the reply was lost but the message is there", async () => {
  await openLesson();
  change("Set all to", "present");
  fireEvent.click(row("Ava").getByRole("button", { name: "Undo mark for Ava" }));
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  told.mockRejectedValue(new Error("offline"));
  notices.mockResolvedValue(ok([note("Ava")]));
  await act(async () => click("Parent informed: Ava"));
  expect(pressed("Ava")).toEqual(["Absent"]);
  expect(screen.getByTestId("save-message").textContent).toMatch(/^Could not reach the server.*just told that Ava can.t come, so Absent is filled in/);
});

it("tells two children with the same name apart in both messages, as the list does", async () => {
  const lesson = await reads();
  const twin = (id: string) => ({ ...kid("Ben"), student_id: id });
  reads.mockResolvedValue(lesson.with(4, ok([kid("Ava"), twin("ben-1"), twin("ben-2")])).with(10, ok([])).with(2, ok({ id: "session" })));
  render(<LessonPage />);
  await screen.findAllByTestId("roster-row");
  change("Set all to", "present");
  told.mockResolvedValue({ error: { message: "no", code: "42501" } });
  notices.mockResolvedValue(ok([note("ben-2")]));
  fireEvent.click(row("Ava").getByRole("button", { name: "Undo mark for Ava" }));
  await act(async () => click("Parent informed: Ava"));
  expect(screen.getByTestId("save-message").textContent).toContain("told that Ben · Enrolled · #2 can");
  notices.mockResolvedValue(ok([note("ben-1"), note("ben-2")]));
  allowWrites();
  await saveNow();
  expect(screen.getByTestId("save-message").textContent).toContain("been told that Ben · Enrolled · #1 can");
});

it("saves Present for an informed child who came after all", async () => {
  await openLesson({ told: ["Ava"] });
  fireEvent.click(row("Ava").getByRole("button", { name: "Present" }));
  notices.mockResolvedValue(ok([note("Ava")]));
  const written = allowWrites();
  told.mockResolvedValue({ error: null });
  await act(async () => click("Parent informed: Ben"));
  expect(pressed("Ava")).toEqual(["Present"]);
  await saveNow();
  expect(written()).toEqual(["Ava:present"]);
});

it("keeps an Absent the admin chose when the message is undone", async () => {
  await openLesson();
  fireEvent.click(row("Ava").getByRole("button", { name: "Absent" }));
  told.mockResolvedValue({ error: null });
  untell.mockResolvedValue({ error: null });
  notices.mockResolvedValue(ok([note("Ava")]));
  await act(async () => click("Parent informed: Ava"));
  notices.mockResolvedValue(ok([]));
  await act(async () => click("Undo parent informed: Ava"));
  expect(pressed("Ava")).toEqual(["Absent"]);
});

it("shows a birthday beside children who share a name, in both booking lists", async () => {
  const lane = { id: "lane", title: "Lane", category_id: "group", start_time: "07:00", day_of_week: "monday" };
  const kai = (id: string, date_of_birth: string, classes: object[]) =>
    ({ id, full_name: "Kai", date_of_birth, is_active: true, student_class_enrolments: classes.map(c => ({ is_active: true, classes: c })) });
  picker.mockResolvedValue(ok([kai("a", "2019-02-03", [lane]), kai("b", "2020-11-30", [])]));
  render(<LessonPage />);
  await screen.findByTestId("roster-row");
  click(/Book a make-up/);
  expect(await screen.findByRole("option", { name: "Kai · born 3 Feb 2019 — Lane" })).toBeTruthy();
  click("Cancel");
  click(/Book a trial/);
  expect(await screen.findByRole("option", { name: "Kai · born 30 Nov 2020" })).toBeTruthy();
});
