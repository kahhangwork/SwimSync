import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { calls, refusalFor, resetHarness, toasts, when, writesIn } from "./testing/saveHarness";

const TODAY = "2026-12-23";
let mockNow = 16 * 60 + 40;

jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-12-23",
}));
jest.mock("@/lib/timeOfDay", () => ({
  ...jest.requireActual("@/lib/timeOfDay"),
  nowMinutesInSg: () => mockNow,
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Glyph = (p: { name: string }) => <Text>{`icon:${p.name}`}</Text>;
  return { Ionicons: Glyph, Feather: Glyph };
});
let mockFocus: () => void = () => {};
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { replace: jest.fn(), push: (...a: unknown[]) => mockPush(...a) },
    useFocusEffect: (cb: () => void) => {
      mockFocus = cb;
      useEffect(() => {
        cb();
      }, [cb]);
    },
  };
});
jest.mock("./dao/markAttendance.repo", () => require("./testing/saveHarness").repoMock);
jest.mock("./dao/markAttendance.rpc", () => require("./testing/saveHarness").rpcMock);
jest.mock("./dao/children.repo", () => require("./testing/saveHarness").childrenMock);
jest.mock("@/lib/supabase", () => require("./testing/saveHarness").supabaseTripwire);
jest.mock("@/components/Toast", () => () => null);
const mockSetLessonsToMark = jest.fn();
const mockCoach = { id: "profile-1", fullName: "Daniel Lim" };
let mockSession: typeof mockCoach | null = mockCoach;
jest.mock("@/store/useAppStore", () => {
  const { showToast } = require("./testing/saveHarness");
  const store = {
    get session() {
      return mockSession;
    },
    showToast,
    setLessonsToMark: (n: number) => mockSetLessonsToMark(n),
  };
  return { useAppStore: (sel: any) => sel(store) };
});

type Klass = {
  id: string;
  title: string;
  day: string;
  start: string;
  end: string;
  kids: [string, string][];
};

const KLASS: Record<string, Klass> = {
  little: { id: "little", title: "Little Fins", day: "wednesday", start: "15:45:00", end: "16:30:00", kids: [["noah", "Noah Lee"], ["ella", "Ella Ng"]] },
  stroke: { id: "stroke", title: "Stroke School", day: "wednesday", start: "16:30:00", end: "17:15:00", kids: [["isla", "Isla Koh"], ["owen", "Owen Teo"]] },
  duo: { id: "duo", title: "Duo", day: "wednesday", start: "17:15:00", end: "18:00:00", kids: [["finn", "Finn Ho"]] },
  junior: { id: "junior", title: "Juniors", day: "wednesday", start: "18:00:00", end: "18:45:00", kids: [["abel", "Abel Poh"], ["sara", "Sara Lau"]] },
  monday: { id: "monday", title: "Improvers", day: "monday", start: "17:00:00", end: "17:45:00", kids: [["jude", "Jude Sim"]] },
  friday: { id: "friday", title: "Private, Leo", day: "friday", start: "09:00:00", end: "09:45:00", kids: [["leo", "Leo Pang"]] },
};

type Db = {
  owned: string[];
  sessions: { id: string; class_id: string; session_date: string; cancelled_at: string | null }[];
  marks: Record<string, Record<string, string>>;
  from: string;
  covering?: { id: string; date: string }[];
  shadowing?: string[];
};
let mockDb: Db;
const mockNoticeRange = jest.fn();
const mockFail: Record<string, boolean> = {};

const mockName = (id: string) => Object.values(KLASS).flatMap((k) => k.kids).find(([k]) => k === id)?.[1] ?? id;
const mockEnrolments = (k: Klass) =>
  k.kids.map(([id, full_name]) => ({
    student_id: id,
    is_active: true,
    enrolled_at: `${mockDb.from}T00:00:00+08:00`,
    unenrolled_at: null,
    students: { id, full_name },
  }));
const mockOk = (data: unknown) => ({ data, error: null });
const mockBroken = { data: null, error: { message: "offline" } };

const mockPresence = { fetch: jest.fn(), answer: jest.fn() };
jest.mock("./dao/presence.rpc", () => ({
  fetchPresenceQuestions: () => mockPresence.fetch(),
  answerPresence: (...a: unknown[]) => mockPresence.answer(...a),
}));
jest.mock("./dao/schedule.rpc", () => ({
  fetchMarkableFloor: async () => null,
  fetchCoveredOutSessions: async () => new Set(),
}));
const mockClassRow = (id: string) => {
  const k = KLASS[id];
  return {
    id, title: k.title, day_of_week: k.day, start_time: k.start, end_time: k.end, location_id: "loc",
    colour: "sky", locations: { name: "Sengkang Swimming Complex", address: "57 Anchorvale Rd" },
    student_class_enrolments: mockEnrolments(k),
  };
};
jest.mock("./dao/schedule.repo", () => ({
  fetchCoach: async () => mockOk({ id: "coach-1" }),
  fetchOwnedClasses: async () =>
    mockFail.schedule
      ? mockBroken
      : mockOk(
          mockDb.owned.map((id) => {
            const k = KLASS[id];
            return {
              id, title: k.title, day_of_week: k.day, start_time: k.start, end_time: k.end, location_id: "loc",
              colour: "sky", locations: { name: "Sengkang Swimming Complex", address: "57 Anchorvale Rd" },
              student_class_enrolments: mockEnrolments(k),
            };
          })
        ),
  fetchRosterRows: async () =>
    mockOk((mockDb.covering ?? []).map((c) => ({ lesson_session_id: `s-${c.id}`, lesson_sessions: { id: `s-${c.id}`, class_id: c.id, session_date: c.date } }))),
  fetchCoveredClasses: async (ids: string[]) => mockOk(ids.map(mockClassRow)),
  fetchShadowAssignments: async () => mockOk((mockDb.shadowing ?? []).map((class_id) => ({ class_id }))),
  fetchShadowedClasses: async (ids: string[]) => mockOk(ids.map(mockClassRow)),
  fetchWindowSessions: async () =>
    mockOk(
      mockDb.sessions.map((s) => ({
        ...s,
        cancellation_reason: null,
        attendance: Object.entries(mockDb.marks[s.id] ?? {}).map(([student_id, status]) => ({ student_id, status })),
      }))
    ),
  fetchTrialBookings: async () => mockOk([]),
  fetchMakeupBookings: async () => mockOk([]),
  fetchNotices: async (_ids: string[], from: string, to: string) => {
    mockNoticeRange(from, to);
    return mockOk([]);
  },
  fetchHolidays: async () => mockOk([]),
}));

import { shownMarks } from "./testing/shownMarks";
import TodayScreen from "@/app/(coach)/schedule/index";

const notices: { now: Record<string, string> } = { now: {} };
const cancelled: { now: string[] } = { now: [] };
const sessionOf = (class_id: string, date: string) =>
  mockDb.sessions.find((s) => s.class_id === class_id && s.session_date === date);

function addSession(class_id: string, session_date: string) {
  const s = { id: `s-${class_id}-${session_date}`, class_id, session_date, cancelled_at: null };
  mockDb.sessions.push(s);
  return s;
}

function adminMarks(class_id: string, marks: Record<string, string>, date = TODAY) {
  const s = sessionOf(class_id, date) ?? addSession(class_id, date);
  mockDb.marks[s.id] = { ...mockDb.marks[s.id], ...marks };
}

function saved(class_id: string, date = TODAY): Record<string, string> {
  const s = sessionOf(class_id, date);
  return s ? (mockDb.marks[s.id] ?? {}) : {};
}

beforeEach(() => {
  resetHarness();
  mockSession = mockCoach;
  mockPush.mockClear();
  mockPresence.fetch.mockReset().mockResolvedValue({ data: [], error: null });
  mockPresence.answer.mockReset().mockResolvedValue({ error: null });
  mockSetLessonsToMark.mockClear();
  mockNow = 16 * 60 + 40;
  for (const k of Object.keys(mockFail)) delete mockFail[k];
  mockDb = { owned: ["little", "stroke", "duo", "junior"], sessions: [], marks: {}, from: "2026-12-23" };
  when("loadClass", async (id: string) => {
    const k = KLASS[id];
    return mockOk({ title: k.title, day_of_week: k.day, coach_id: "coach-1", student_class_enrolments: mockEnrolments(k) });
  });
  notices.now = {};
  cancelled.now = [];
  when("loadNotices", async () => mockOk(Object.entries(notices.now).map(([student_id, id]) => ({ id, student_id }))));
  when("loadSession", async (id: string, date: string) => mockOk(sessionOf(id, date) ?? null));
  when("loadSessionId", async (id: string, date: string) => mockOk(sessionOf(id, date) ?? null));
  when("createSession", async (id: string, date: string) => mockOk(addSession(id, date)));
  when("loadAttendance", async (sid: string) =>
    mockOk(
      Object.entries(mockDb.marks[sid] ?? {}).map(([student_id, status]) => ({
        id: `${sid}-${student_id}`, student_id, status, students: { id: student_id, full_name: mockName(student_id) }, marked_by: "admin-1", marker: { full_name: "Olive Owner" }, last_edited_by: null, editor: null,
      }))
    )
  );
  when("upsertAttendance", async (rows: Parameters<typeof refusalFor>[0]) => {
    const error = refusalFor(rows, { marks: mockDb.marks[rows[0].lesson_session_id] ?? {}, notices: notices.now, cancelled: cancelled.now, nameOf: (id) => (id === "cal" ? "Cal Yeo" : mockName(id)) });
    if (error) return { error };
    for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
    return { error: null };
  });
});

const card = (id: string, date = TODAY) => within(screen.getByTestId(`lesson-card-${id}-${date}`));
const hasCard = (id: string, date = TODAY) => screen.queryByTestId(`lesson-card-${id}-${date}`) !== null;
const hasRow = (id: string, date = TODAY) => screen.queryByTestId(`lesson-row-${id}-${date}`) !== null;

async function open() {
  render(<TodayScreen />);
  await waitFor(() => expect(screen.queryAllByTestId(/^(lesson-card|lesson-row|done-row)/).length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryAllByTestId("lesson-save").length).toBe(screen.queryAllByTestId(/^lesson-card/).length));
}
const saveIn = (id: string, date = TODAY) => fireEvent.press(card(id, date).getByTestId("lesson-save"));

describe("Today", () => {
  it("the lesson on now and the one that ended are open; later ones are one line each", async () => {
    await open();
    expect(screen.getByText("Wednesday 23 Dec")).toBeTruthy();
    expect(screen.getByText("4 lessons, 7 children. 4 left to mark")).toBeTruthy();
    expect([hasCard("little"), hasCard("stroke"), hasRow("duo"), hasRow("junior")]).toEqual([true, true, true, true]);
    expect(card("stroke").getByText("Now")).toBeTruthy();
    expect(card("little").getByText("Not marked")).toBeTruthy();
    expect(within(screen.getByTestId(`lesson-row-junior-${TODAY}`)).getByText("Abel and Sara")).toBeTruthy();
  });

  it("while the sign-in is still loading, nothing is said to be marked", async () => {
    mockSession = null;
    render(<TodayScreen />);
    await act(async () => {});
    expect(screen.queryByText(/Everything is marked|No lessons today/)).toBeNull();
    mockSession = mockCoach;
    screen.rerender(<TodayScreen />);
    await waitFor(() => expect(hasCard("stroke")).toBe(true));
  });

  it("opening Today, opening a later lesson and looking at a child writes nothing", async () => {
    await open();
    fireEvent.press(screen.getByTestId(`lesson-row-duo-${TODAY}`));
    await waitFor(() => expect(card("duo").getByText("Mark Finn to save")).toBeTruthy());
    fireEvent.press(card("stroke").getByLabelText("Isla Koh: Present"));
    expect(card("stroke").getByText("Not saved")).toBeTruthy();
    screen.unmount();
    await act(async () => {});
    expect(writesIn()).toEqual([]);
    expect(mockDb.sessions).toEqual([]);
  });

  it("a saved lesson moves to Done with its count, and Edit opens it again", async () => {
    await open();
    fireEvent.press(card("stroke").getByText("All present"));
    fireEvent.press(card("stroke").getByLabelText("Owen Teo: Absent"));
    saveIn("stroke");
    await waitFor(() => expect(screen.getByTestId(`done-row-stroke-${TODAY}`)).toBeTruthy());
    expect(saved("stroke")).toEqual({ isla: "present", owen: "absent" });
    expect(screen.getByText("1 present, 1 absent")).toBeTruthy();
    expect(screen.getByText("4 lessons, 7 children. 3 left to mark")).toBeTruthy();
    fireEvent.press(screen.getByTestId(`done-row-stroke-${TODAY}`));
    await screen.findByText("Save: 1 present, 1 absent");
    expect(saved("stroke")).toEqual({ isla: "present", owen: "absent" });
  });

  it("marks not saved yet stay when another lesson is saved and when the screen is opened again", async () => {
    await open();
    fireEvent.press(card("little").getByLabelText("Noah Lee: Present"));
    fireEvent.press(card("stroke").getByText("All present"));
    saveIn("stroke");
    await waitFor(() => expect(screen.getByTestId(`done-row-stroke-${TODAY}`)).toBeTruthy());
    await act(async () => mockFocus());
    expect(card("little").getByLabelText("Noah Lee: Present").props.accessibilityState.selected).toBe(true);
    expect(card("little").getByText("Mark Ella to save")).toBeTruthy();
    expect(saved("little")).toEqual({});
  });

  it("the red number counts past days only: an earlier lesson today is still today's work", async () => {
    await open();
    expect(card("little").getByText("Not marked")).toBeTruthy();
    expect(mockSetLessonsToMark).toHaveBeenLastCalledWith(0);
  });

  it("past lessons are named, with the month they hold up, oldest first, and can be marked here", async () => {
    mockDb.owned = ["stroke", "monday"];
    mockDb.from = "2026-12-14";
    adminMarks("stroke", { isla: "present", owen: "present" }, "2026-12-16");
    await open();
    expect(screen.getByText("2 lessons not marked")).toBeTruthy();
    expect(screen.getByText("December can't be billed until they are marked.")).toBeTruthy();
    expect(mockSetLessonsToMark).toHaveBeenLastCalledWith(2);
    fireEvent.press(card("monday", "2026-12-14").getByLabelText("Jude Sim: Present"));
    saveIn("monday", "2026-12-14");
    await waitFor(() => expect(hasCard("monday", "2026-12-14")).toBe(false));
    expect(saved("monday", "2026-12-14")).toEqual({ jude: "present" });
    expect(screen.getByText("1 lesson from Monday not marked")).toBeTruthy();
    expect(screen.getByText("December can't be billed until it is marked.")).toBeTruthy();
  });

  it("saving the last past lesson keeps the marks not saved yet on the lesson running now", async () => {
    mockDb.owned = ["stroke", "monday"];
    mockDb.from = "2026-12-21";
    await open();
    fireEvent.press(card("stroke").getByLabelText("Isla Koh: Present"));
    fireEvent.press(card("monday", "2026-12-21").getByLabelText("Jude Sim: Present"));
    saveIn("monday", "2026-12-21");
    await waitFor(() => expect(hasCard("monday", "2026-12-21")).toBe(false));
    expect(screen.queryByText(/not marked$/)).toBeNull();
    expect(card("stroke").getByLabelText("Isla Koh: Present").props.accessibilityState.selected).toBe(true);
    expect(card("stroke").getByText("Mark Owen to save")).toBeTruthy();
  });

  it("saving one lesson reads the other open lessons again, so an admin's new mark is seen", async () => {
    await open();
    adminMarks("little", { noah: "absent" });
    fireEvent.press(card("stroke").getByText("All present"));
    saveIn("stroke");
    await waitFor(() => expect(card("little").getByLabelText("Noah Lee: Absent").props.accessibilityState.selected).toBe(true));
  });

  it.each(["All present", "All absent"])("%s, then a parent's message arrives: nothing is saved, the child is named, the next save works", async (all) => {
    await open();
    fireEvent.press(card("stroke").getByText(all));
    notices.now = { owen: "note-1" };
    saveIn("stroke");
    await waitFor(() => expect(toasts().at(-1)?.[0]).toMatch(/^Not saved yet\. The school was just told that Owen Teo can't come/));
    expect(saved("stroke")).toEqual({});
    await waitFor(() => expect(card("stroke").queryByText("Saving…")).toBeNull());
    saveIn("stroke");
    await waitFor(() => expect(saved("stroke")).toEqual({ isla: all === "All present" ? "present" : "absent", owen: "absent" }));
  });

  it("All present with a make-up whose booking is cancelled meanwhile: the child leaves the card, the next save works", async () => {
    when("loadMakeupBookings", async (id: string) =>
      mockOk(id === "stroke" && !cancelled.now.length ? [{ student_id: "cal", students: { id: "cal", full_name: "Cal Yeo" } }] : [])
    );
    await open();
    fireEvent.press(card("stroke").getByText("All present"));
    cancelled.now = ["cal"];
    saveIn("stroke");
    await waitFor(() => expect(toasts()).toEqual([["Not saved yet. Cal Yeo is off the list, because the booking was cancelled. Check the marks, then save again.", "error"]]));
    await waitFor(() => expect(card("stroke").queryByTestId("child-row-cal")).toBeNull());
    await waitFor(() => expect(card("stroke").queryByText("Saving…")).toBeNull());
    saveIn("stroke");
    await waitFor(() => expect(saved("stroke")).toEqual({ isla: "present", owen: "present" }));
  });

  it("the only child's booking is cancelled meanwhile: the card has nothing left to save", async () => {
    when("loadClass", async (id: string) => mockOk({ title: KLASS[id].title, day_of_week: KLASS[id].day, coach_id: "coach-1", student_class_enrolments: [] }));
    when("loadMakeupBookings", async (id: string) =>
      mockOk(id === "stroke" && !cancelled.now.length ? [{ student_id: "cal", students: { id: "cal", full_name: "Cal Yeo" } }] : [])
    );
    render(<TodayScreen />);
    await screen.findByTestId("child-row-cal");
    fireEvent.press(card("stroke").getByText("Rained out"));
    expect(card("stroke").getByText("Not saved")).toBeTruthy();
    cancelled.now = ["cal"];
    saveIn("stroke");
    await waitFor(() => expect(toasts()).toEqual([["Not saved yet. Cal Yeo is off the list, because the booking was cancelled.", "error"]]));
    await waitFor(() => expect(card("stroke").queryByText("Not saved")).toBeNull());
    expect(card("stroke").queryByTestId("lesson-save")).toBeNull();
  });

  it("a later lesson's booking is cancelled just as it is being saved: it is left to the coach, who is told why", async () => {
    when("loadMakeupBookings", async (id: string) =>
      mockOk(id === "junior" && !cancelled.now.length ? [{ student_id: "cal", students: { id: "cal", full_name: "Cal Yeo" } }] : [])
    );
    await open();
    fireEvent.press(card("stroke").getByText("Rained out"));
    fireEvent.press(card("stroke").getByText(/^Same for my/));
    when("upsertAttendance", async (rows: Parameters<typeof refusalFor>[0]) => {
      if (rows.some((r) => r.student_id === "cal")) {
        cancelled.now = ["cal"];
        return { error: refusalFor(rows, { marks: {}, notices: {}, cancelled: ["cal"] }) };
      }
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    saveIn("stroke");
    await screen.findByText("6:00 PM, Juniors: a booking in it was just cancelled. Open it, then save it.");
    expect([saved("duo"), saved("junior")]).toEqual([{ finn: "cancelled_rain" }, {}]);
  });

  it("an admin marked the open lesson, whose record did not exist yet: their marks are shown, not written over", async () => {
    await open();
    fireEvent.press(card("stroke").getByText("All present"));
    adminMarks("stroke", { isla: "absent", owen: "absent" });
    saveIn("stroke");
    await waitFor(() => expect(toasts().at(-1)?.[0]).toMatch(/^Not saved yet\. Olive Owner marked Isla Koh and Owen Teo while this was open/));
    expect(saved("stroke")).toEqual({ isla: "absent", owen: "absent" });
    expect(card("stroke").getByLabelText("Isla Koh: Absent").props.accessibilityState.selected).toBe(true);
  });

  it.each(["Rained out", "Cancelled"])("%s over earlier marks, with later lessons ticked, and an admin marks one child: the card shows what the next save sends, and says the later lessons are off", async (label) => {
    const status = label === "Cancelled" ? "cancelled_coach" : "cancelled_rain";
    await open();
    fireEvent.press(card("stroke").getByText("All present"));
    fireEvent.press(card("stroke").getByText(label));
    fireEvent.press(card("stroke").getByText(/^Same for my/));
    adminMarks("stroke", { owen: "present" });
    saveIn("stroke");
    await waitFor(() => expect(toasts().at(-1)?.[0]).toMatch(/^Not saved yet\. Olive Owner marked Owen Teo while this was open\. The new marks are shown\. Your later lessons are not included now\. Check/));
    await waitFor(() => expect(card("stroke").queryByText("Saving…")).toBeNull());
    expect(shownMarks(card("stroke"), ["isla", "owen"])).toEqual({ isla: status, owen: "present" });
    saveIn("stroke");
    await waitFor(() => expect(saved("stroke")).toEqual({ isla: status, owen: "present" }));
    expect([saved("duo"), saved("junior")]).toEqual([{}, {}]);
  });

  it("rained out with later lessons ticked, and a booking is cancelled: the lesson stays rained out and the later lessons still go", async () => {
    when("loadMakeupBookings", async (id: string) =>
      mockOk(id === "stroke" && !cancelled.now.length ? [{ student_id: "cal", students: { id: "cal", full_name: "Cal Yeo" } }] : [])
    );
    await open();
    fireEvent.press(card("stroke").getByText("Rained out"));
    fireEvent.press(card("stroke").getByText(/^Same for my/));
    cancelled.now = ["cal"];
    saveIn("stroke");
    await waitFor(() => expect(toasts().at(-1)?.[0]).toBe("Not saved yet. Cal Yeo is off the list, because the booking was cancelled. Check the marks, then save again."));
    await waitFor(() => expect(card("stroke").getByText("Save: rained out, 3 lessons")).toBeTruthy());
    saveIn("stroke");
    await waitFor(() => expect(saved("junior")).toEqual({ abel: "cancelled_rain", sara: "cancelled_rain" }));
    expect(saved("stroke")).toEqual({ isla: "cancelled_rain", owen: "cancelled_rain" });
  });

  it("a day with only a cancelled lesson shows it and why, not a day off", async () => {
    mockDb.owned = ["stroke"];
    mockDb.sessions.push({ ...addSession("stroke", TODAY), cancelled_at: "2026-12-22T00:00:00Z" });
    mockDb.sessions.shift();
    render(<TodayScreen />);
    await screen.findByText("Nothing to mark");
    expect(screen.getByText("No lessons today")).toBeTruthy();
    expect(hasRow("stroke")).toBe(true);
    expect(screen.queryByText("See the week")).toBeNull();
  });

  it("parents' messages are read for the past lessons too", async () => {
    mockDb.from = "2026-12-14";
    mockNoticeRange.mockClear();
    await open();
    expect(mockNoticeRange.mock.calls[0][0] <= "2026-12-14").toBe(true);
    expect(mockNoticeRange.mock.calls[0][1] >= TODAY).toBe(true);
  });

  it("all marked: says so and names the next lesson", async () => {
    mockDb.owned = ["stroke", "friday"];
    adminMarks("stroke", { isla: "present", owen: "cancelled_rain" });
    await open();
    expect(screen.getByText("All done for today")).toBeTruthy();
    expect(screen.getByText("Your next lesson is Fri 25 Dec, 9:00 AM.")).toBeTruthy();
    expect(screen.getByText("Your lesson is marked")).toBeTruthy();
  });

  it("a class the coach shadows today stays on Today when they also cover it next week", async () => {
    mockDb.owned = [];
    mockDb.shadowing = ["stroke"];
    mockDb.covering = [{ id: "stroke", date: "2026-12-30" }];
    render(<TodayScreen />);
    await waitFor(() => expect(hasRow("stroke")).toBe(true));
    expect(screen.queryByText("See the week")).toBeNull();
  });

  it("a day off shows the next lesson and the way to the week", async () => {
    mockDb.owned = ["friday"];
    render(<TodayScreen />);
    await screen.findByText("No lessons today. Next lesson, Fri 25 Dec");
    expect(screen.getByText("Coach Daniel Lim")).toBeTruthy();
    expect(screen.getByText("Everything is marked")).toBeTruthy();
    fireEvent.press(screen.getByText("See the week"));
    expect(mockPush).toHaveBeenCalledWith("/(coach)/week");
  });

  it("a load that fails is an error with a retry, never 'Everything is marked'", async () => {
    mockFail.schedule = true;
    render(<TodayScreen />);
    await screen.findByText("Your lessons could not be loaded");
    expect(screen.queryByText("Everything is marked")).toBeNull();
    expect(screen.queryByText("All done for today")).toBeNull();
    mockFail.schedule = false;
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(hasCard("stroke")).toBe(true));
    expect(screen.queryByText("Your lessons could not be loaded")).toBeNull();
  });
});

describe("Same for my later lessons today", () => {
  async function rainOut(label = "Rained out") {
    await open();
    fireEvent.press(card("stroke").getByText(label));
    fireEvent.press(card("stroke").getByText(/^Same for my/));
  }
  const finished = () => waitFor(() => expect(toasts().some(([t]) => /^Saved\. \d/.test(String(t)))).toBe(true));

  it("without the tick only this lesson is saved", async () => {
    await open();
    fireEvent.press(card("stroke").getByText("Rained out"));
    expect(card("stroke").getByText("Same for my 2 later lessons today")).toBeTruthy();
    saveIn("stroke");
    await waitFor(() => expect(screen.getByTestId(`done-row-stroke-${TODAY}`)).toBeTruthy());
    expect([saved("stroke"), saved("duo"), saved("junior")]).toEqual([
      { isla: "cancelled_rain", owen: "cancelled_rain" }, {}, {},
    ]);
  });

  it.each([
    ["Rained out", "cancelled_rain", "Save: rained out, 3 lessons"],
    ["Cancelled", "cancelled_coach", "Save: cancelled, 3 lessons"],
  ])("%s: this lesson, then each later one on its own; the earlier unmarked one is left alone", async (label, status, button) => {
    await rainOut(label);
    expect(card("stroke").getByText(button)).toBeTruthy();
    saveIn("stroke");
    await finished();
    expect([saved("stroke"), saved("duo"), saved("junior"), saved("little")]).toEqual([
      { isla: status, owen: status }, { finn: status }, { abel: status, sara: status }, {},
    ]);
    const lessons = calls.filter((c) => c.fn === "upsertAttendance").map((c) => new Set((c.args[0] as any[]).map((r) => r.lesson_session_id)).size);
    expect(lessons).toEqual([1, 1, 1]);
    expect(toasts()).toContainEqual([`Saved. 3 lessons: ${label.toLowerCase()}.`, "success"]);
    expect(mockDb.sessions.every((s) => s.cancelled_at === null)).toBe(true);
  });

  it("the second save fails: the first stays saved, the failed one is named, the third still goes", async () => {
    await rainOut();
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-duo")) return { error: { code: "XX000", message: "boom" } };
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    saveIn("stroke");
    await finished();
    await screen.findByText("1 lesson was not saved");
    expect(screen.getByText("5:15 PM, Duo: it could not be saved.")).toBeTruthy();
    expect([saved("stroke"), saved("duo"), saved("junior")]).toEqual([
      { isla: "cancelled_rain", owen: "cancelled_rain" }, {}, { abel: "cancelled_rain", sara: "cancelled_rain" },
    ]);
    expect(toasts()).toContainEqual(["Saved. 2 lessons: rained out.", "info"]);
  });

  it("the first save fails: no later lesson is touched", async () => {
    await rainOut();
    when("upsertAttendance", async () => ({ error: { code: "XX000", message: "boom" } }));
    saveIn("stroke");
    await waitFor(() => expect(toasts().length).toBeGreaterThan(0));
    await act(async () => {});
    expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(1);
    expect(card("stroke").getByText("Not saved")).toBeTruthy();
    expect([saved("duo"), saved("junior")]).toEqual([{}, {}]);
  });

  it("an admin marked a later lesson first: it is skipped, named, and their marks stay", async () => {
    await rainOut();
    adminMarks("junior", { abel: "present", sara: "absent" });
    saveIn("stroke");
    await finished();
    await screen.findByText("6:00 PM, Juniors: it was already marked.");
    expect(saved("junior")).toEqual({ abel: "present", sara: "absent" });
    expect(saved("duo")).toEqual({ finn: "cancelled_rain" });
  });

  it("an admin marks a later lesson just as it is being saved: their marks stay", async () => {
    await rainOut();
    when("loadCoachRecord", async () => {
      if (saved("duo").finn) adminMarks("junior", { abel: "present" });
      return mockOk({ id: "coach-1" });
    });
    saveIn("stroke");
    await finished();
    await screen.findByText("6:00 PM, Juniors: it was already marked.");
    expect(saved("junior")).toEqual({ abel: "present" });
    expect(toasts().map(([t]) => t).filter((t) => /marked/.test(String(t)))).toEqual([]);
  });

  it("an admin marked one child of a later lesson: the whole lesson is still left to them", async () => {
    await rainOut();
    adminMarks("junior", { abel: "present" });
    saveIn("stroke");
    await finished();
    expect(saved("junior")).toEqual({ abel: "present" });
    expect(screen.getByText("6:00 PM, Juniors: it was already marked.")).toBeTruthy();
  });

  it("a later lesson that can't be read again is not saved", async () => {
    await rainOut();
    adminMarks("junior", { abel: "present", sara: "absent" });
    const read = async (sid: string) => (sid.startsWith("s-junior") ? { data: null, error: { message: "offline" } } : { data: [], error: null });
    when("loadAttendance", read);
    saveIn("stroke");
    await finished();
    await screen.findByText("6:00 PM, Juniors: this lesson could not be loaded.");
    expect(saved("junior")).toEqual({ abel: "present", sara: "absent" });
  });

  it("a lesson the coach has started marking is not one of the later ones", async () => {
    await open();
    fireEvent.press(screen.getByTestId(`lesson-row-junior-${TODAY}`));
    await waitFor(() => expect(card("junior").getByLabelText("Abel Poh: Present")).toBeTruthy());
    fireEvent.press(card("junior").getByLabelText("Abel Poh: Present"));
    fireEvent.press(card("stroke").getByText("Rained out"));
    fireEvent.press(card("stroke").getByText("Same for my later lesson today"));
    saveIn("stroke");
    await finished();
    expect(saved("duo")).toEqual({ finn: "cancelled_rain" });
    expect(saved("junior")).toEqual({});
    expect(card("junior").getByLabelText("Abel Poh: Present").props.accessibilityState.selected).toBe(true);
  });

  it("a lesson the coach starts marking while the earlier ones are being saved is left to them", async () => {
    await rainOut();
    fireEvent.press(screen.getByTestId(`lesson-row-junior-${TODAY}`));
    await waitFor(() => expect(card("junior").getByLabelText("Abel Poh: Present")).toBeTruthy());
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-duo")) await held;
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    saveIn("stroke");
    await waitFor(() => expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(2));
    fireEvent.press(card("junior").getByLabelText("Abel Poh: Present"));
    await act(async () => release());
    await finished();
    expect(screen.getByText("6:00 PM, Juniors: you have started marking it.")).toBeTruthy();
    expect(saved("junior")).toEqual({});
    expect(card("junior").getByLabelText("Abel Poh: Present").props.accessibilityState.selected).toBe(true);
  });

  it.each([
    ["Rained out", {}, "5:15 PM, Duo: another coach was due to shadow it. Check if they came, then save it."],
    ["Cancelled", { finn: "cancelled_coach" }, null],
  ] as const)("%s on a later lesson with a shadowing coach", async (button, duo, line) => {
    mockDb.owned = ["stroke", "duo"];
    when("sessionShadowCoaches", async (classId: string) => mockOk(classId === "duo" ? [{ coach_id: "sam", full_name: "Sam Ong", absent: false }] : []));
    await open();
    fireEvent.press(card("stroke").getByText(button));
    fireEvent.press(card("stroke").getByText("Same for my later lesson today"));
    saveIn("stroke");
    await finished();
    expect(saved("duo")).toEqual(duo);
    if (line) expect(screen.getByText(line)).toBeTruthy();
    else expect(screen.queryByText(/not saved$/)).toBeNull();
  });

  it("rain, when the later lesson's shadowing coaches can't be read: it is left to the coach", async () => {
    mockDb.owned = ["stroke", "duo"];
    when("sessionShadowCoaches", async (classId: string) => (classId === "duo" ? mockBroken : mockOk([])));
    await rainOut();
    saveIn("stroke");
    await finished();
    expect(saved("duo")).toEqual({});
    expect(screen.getByText("5:15 PM, Duo: its shadowing coaches could not be checked.")).toBeTruthy();
  });

  it("the later lesson being saved right now can't be marked at the same time", async () => {
    mockDb.owned = ["stroke", "duo"];
    await open();
    fireEvent.press(screen.getByTestId(`lesson-row-duo-${TODAY}`));
    await waitFor(() => expect(card("duo").getByLabelText("Finn Ho: Present")).toBeTruthy());
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-duo")) await held;
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    fireEvent.press(card("stroke").getByText("Rained out"));
    fireEvent.press(card("stroke").getByText("Same for my later lesson today"));
    saveIn("stroke");
    await waitFor(() => expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(2));
    expect(card("duo").getByLabelText("Finn Ho: Present").props.accessibilityState.disabled).toBe(true);
    await act(async () => release());
    await finished();
    expect(saved("duo")).toEqual({ finn: "cancelled_rain" });
  });

  it("a later lesson already saved stays locked until its card shows the new marks", async () => {
    mockDb.owned = ["stroke", "duo", "junior"];
    await open();
    fireEvent.press(screen.getByTestId(`lesson-row-duo-${TODAY}`));
    await waitFor(() => expect(card("duo").getByLabelText("Finn Ho: Present")).toBeTruthy());
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-junior")) await held;
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    fireEvent.press(card("stroke").getByText("Rained out"));
    fireEvent.press(card("stroke").getByText(/^Same for my 2 later/));
    saveIn("stroke");
    await waitFor(() => expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(3));
    expect(card("duo").getByLabelText("Finn Ho: Present").props.accessibilityState.disabled).toBe(true);
    await act(async () => release());
    await finished();
    expect(saved("duo")).toEqual({ finn: "cancelled_rain" });
  });

  it("a second lesson saved for its later ones while the first is still saving: every later lesson is saved once", async () => {
    await rainOut();
    fireEvent.press(card("little").getByText("Cancelled"));
    fireEvent.press(card("little").getByText(/^Same for my/));
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-duo")) await held;
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    saveIn("stroke");
    await waitFor(() => expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(2));
    saveIn("little");
    await waitFor(() => expect(saved("little")).toEqual({ noah: "cancelled_coach", ella: "cancelled_coach" }));
    await act(async () => release());
    await finished();
    expect([saved("stroke"), saved("duo"), saved("junior")]).toEqual([
      { isla: "cancelled_rain", owen: "cancelled_rain" }, { finn: "cancelled_rain" }, { abel: "cancelled_rain", sara: "cancelled_rain" },
    ]);
    expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(4);
    expect(toasts()).toContainEqual(["Saved. 3 lessons: rained out.", "success"]);
    expect(screen.queryByText(/not saved$/)).toBeNull();
  });

  it("a second set of later lessons joins the first while it is saving, each with its own status", async () => {
    await open();
    fireEvent.press(screen.getByTestId(`lesson-row-duo-${TODAY}`));
    await waitFor(() => expect(card("duo").getByText("Rained out")).toBeTruthy());
    fireEvent.press(card("duo").getByText("Rained out"));
    fireEvent.press(card("duo").getByText("Same for my later lesson today"));
    fireEvent.press(card("little").getByText("Cancelled"));
    fireEvent.press(card("little").getByText(/^Same for my/));
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    when("upsertAttendance", async (rows: any[]) => {
      if (rows[0].lesson_session_id.startsWith("s-junior")) await held;
      for (const r of rows) (mockDb.marks[r.lesson_session_id] ??= {})[r.student_id] = r.status;
      return { error: null };
    });
    saveIn("duo");
    await waitFor(() => expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(2));
    saveIn("little");
    await waitFor(() => expect(Object.keys(saved("little"))).toHaveLength(2));
    await act(async () => release());
    await finished();
    expect([saved("little"), saved("stroke"), saved("duo"), saved("junior")]).toEqual([
      { noah: "cancelled_coach", ella: "cancelled_coach" },
      { isla: "cancelled_coach", owen: "cancelled_coach" },
      { finn: "cancelled_rain" },
      { abel: "cancelled_rain", sara: "cancelled_rain" },
    ]);
    expect(toasts()).toContainEqual(["Saved. 4 lessons.", "success"]);
  });

  it("a past lesson never offers it, and It ran never does", async () => {
    mockDb.owned = ["stroke", "duo", "monday"];
    mockDb.from = "2026-12-21";
    await open();
    fireEvent.press(card("monday", "2026-12-21").getByText("Rained out"));
    expect(card("monday", "2026-12-21").queryByText(/^Same for my/)).toBeNull();
    expect(card("stroke").queryByText(/^Same for my/)).toBeNull();
  });
});

describe("Were you there for this lesson?", () => {
  const rained = { session_id: "s-mon", class_title: "Improvers", session_date: "2026-12-21", start_time: "17:00:00", rained: true };
  const empty = { ...rained, session_id: "s-tue", session_date: "2026-12-22", rained: false };
  const ask = (...rows: object[]) => mockPresence.fetch.mockResolvedValue({ data: rows, error: null });
  const yes = "Yes, I was there: Mon 21 Dec, 5:00 PM, Improvers";

  it("asks once for each lesson, and the answer takes it away", async () => {
    ask(rained, empty);
    await open();
    expect(await screen.findAllByText("Were you there for this lesson?")).toHaveLength(2);
    expect(screen.getByText("It was rained out. You are paid only if you were there.")).toBeTruthy();
    expect(screen.getByText("No child came. You are paid only if you were there.")).toBeTruthy();
    ask(empty);
    fireEvent.press(screen.getByLabelText(yes));
    await waitFor(() => expect(screen.getAllByText("Were you there for this lesson?").length).toBe(1));
    expect(mockPresence.answer.mock.calls).toEqual([["s-mon", true]]);
    expect(toasts().at(-1)?.[0]).toBe("Saved. You are paid for this lesson.");
  });

  it("a refused answer stays on the page and says why", async () => {
    ask(rained);
    mockPresence.answer.mockResolvedValue({ error: { code: "LP002", message: "this lesson is already answered. Ask the school to change it" } });
    await open();
    fireEvent.press(await screen.findByLabelText(yes));
    await waitFor(() => expect(toasts().at(-1)?.[0]).toMatch(/already answered/));
    expect(screen.getByText("Were you there for this lesson?")).toBeTruthy();
  });

  it("two quick presses send one answer", async () => {
    ask(rained);
    await open();
    const press = await screen.findByLabelText(yes);
    act(() => {
      fireEvent.press(press);
      fireEvent.press(press);
    });
    await waitFor(() => expect(toasts().length).toBeGreaterThan(0));
    expect(mockPresence.answer).toHaveBeenCalledTimes(1);
  });

  it("a check that failed says so, and can be tried again", async () => {
    mockPresence.fetch.mockResolvedValue({ data: null, error: { message: "offline" } });
    await open();
    expect(await screen.findByText("Could not check if you need to answer for a lesson")).toBeTruthy();
    ask(rained);
    fireEvent.press(screen.getByText("Check again"));
    expect(await screen.findByText("Were you there for this lesson?")).toBeTruthy();
    expect(screen.queryByText(/Could not check if you need/)).toBeNull();
  });

  it("asks again after a lesson is saved", async () => {
    await open();
    ask({ ...rained, session_id: "s-now", session_date: "2026-12-23", class_title: "Stroke School" });
    fireEvent.press(card("stroke").getByText("Rained out"));
    saveIn("stroke");
    expect(await screen.findByText("Were you there for this lesson?")).toBeTruthy();
  });
});
