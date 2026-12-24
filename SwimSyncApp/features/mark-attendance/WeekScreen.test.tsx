import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { WeekLesson } from "./types";
import { repoMock, resetHarness, when, writesIn } from "./testing/saveHarness";

jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-12-23",
}));
jest.mock("@/lib/timeOfDay", () => ({ ...jest.requireActual("@/lib/timeOfDay"), nowMinutesInSg: () => 1000 }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: {},
    useFocusEffect: (cb: () => void) =>
      useEffect(() => {
        cb();
      }, [cb]),
  };
});
jest.mock("./dao/markAttendance.repo", () => require("./testing/saveHarness").repoMock);
jest.mock("./dao/markAttendance.rpc", () => require("./testing/saveHarness").rpcMock);
jest.mock("./dao/children.repo", () => require("./testing/saveHarness").childrenMock);
jest.mock("@/lib/supabase", () => require("./testing/saveHarness").supabaseTripwire);
jest.mock("@/components/Toast", () => () => null);
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: any) => sel(require("./testing/saveHarness").store),
}));
jest.mock("@/lib/confirm", () => ({
  confirmAction: (...a: any[]) => require("./testing/saveHarness").confirmAction(...a),
}));
const mockOpenURL = jest.fn(async () => true);
jest.mock("react-native/Libraries/Linking/Linking", () => ({
  __esModule: true,
  default: { openURL: (...a: unknown[]) => (mockOpenURL as jest.Mock)(...a) },
}));

let mockLessons: WeekLesson[] = [];
let mockFailed = false;
let mockNotLoaded: string[] = [];
const mockLoad = jest.fn(async () => undefined);
const mockHolidays = new Map([["2026-12-25", "Christmas Day"]]);
jest.mock("./domain/useScheduleLoad", () => ({
  useScheduleLoad: (w: { weekStart: string; weekEnd: string }) => ({
    weekLessons: mockLessons.filter((l) => l.date >= w.weekStart && l.date <= w.weekEnd),
    needsMarking: [],
    floor: null,
    loading: false,
    failed: mockFailed,
    notLoaded: mockNotLoaded,
    truncated: false,
    holidays: mockHolidays,
    children: [
      { id: "isla", name: "Isla Koh", classes: [{ title: "Stroke School", dayOfWeek: "wednesday", startTime: "16:30:00" }] },
      { id: "owen", name: "Owen Teo", classes: [{ title: "Stroke School", dayOfWeek: "wednesday", startTime: "16:30:00" }] },
    ],
    loadData: mockLoad,
  }),
}));

import WeekScreen from "@/app/(coach)/week/index";
import { confirms } from "./testing/saveHarness";

function lesson(over: Partial<WeekLesson> = {}): WeekLesson {
  return {
    classId: "stroke", date: "2026-12-23", startTime: "16:30:00", endTime: "17:15:00", title: "Stroke School",
    location: "Sengkang Swimming Complex", locationId: "l", address: "57 Anchorvale Rd", colour: "sky", sessionId: "s1",
    progress: { kind: "upcoming" }, summary: "", students: 2, guests: 0,
    children: [
      { id: "isla", name: "Isla Koh", guest: null, status: null },
      { id: "owen", name: "Owen Teo", guest: null, status: null },
    ],
    told: ["owen"], role: "owner", classCoach: null, cancelled: false, cancelReason: null, ...over,
  };
}

beforeEach(() => {
  resetHarness();
  mockOpenURL.mockClear();
  mockLoad.mockClear();
  mockFailed = false;
  mockNotLoaded = [];
  mockLessons = [
    lesson(),
    lesson({ classId: "thu", date: "2026-12-24", title: "Little Fins", told: [], sessionId: null }),
    lesson({ classId: "sat", date: "2026-12-26", title: "Improvers", cancelled: true, cancelReason: "Pool closed" }),
    lesson({ classId: "next", date: "2026-12-30", title: "Next Week Class", told: [] }),
  ];
  when("loadClass", async () => ({
    data: {
      title: "Stroke School", day_of_week: "wednesday", coach_id: "coach-1",
      student_class_enrolments: [{ is_active: true, enrolled_at: "2026-01-01T00:00:00+08:00", unenrolled_at: null, students: { id: "isla", full_name: "Isla Koh" } }],
    },
    error: null,
  }));
  when("fetchChildDetails", async () => ({
    data: [{ id: "isla", full_name: "Isla Koh", date_of_birth: "2018-06-01", notes: "Asthma, inhaler in bag", tenant_levels: { label: "Level 3" } }],
    error: null,
  }));
});

async function open() {
  render(<WeekScreen />);
  await screen.findByText("This week");
  await act(async () => {});
}

describe("Week", () => {
  it("opens on today; each day says how many lessons it has", async () => {
    await open();
    expect(screen.getByLabelText("Wed 23, 1 lesson").props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText("Mon 21, 0 lessons")).toBeTruthy();
    expect(screen.getByText("4:30 PM, Stroke School")).toBeTruthy();
    expect(screen.getByText("Isla and Owen")).toBeTruthy();
    expect(screen.getByText("Owen absent, parent informed")).toBeTruthy();
  });

  it("a day with nothing says so, and a public holiday is named", async () => {
    await open();
    fireEvent.press(screen.getByLabelText("Mon 21, 0 lessons"));
    expect(screen.getByText("No lessons")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Fri 25, 0 lessons"));
    expect(screen.getByText("Christmas Day")).toBeTruthy();
    expect(screen.getByText("Public holiday, no lessons.")).toBeTruthy();
  });

  it("next week, and no further", async () => {
    await open();
    fireEvent.press(screen.getByLabelText("Next week"));
    expect(screen.getByLabelText("Next week").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("4:30 PM, Next Week Class")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Previous week"));
    expect(screen.getByText("4:30 PM, Stroke School")).toBeTruthy();
  });

  it("a lesson opens with its children, their ages, notes and the map", async () => {
    await open();
    fireEvent.press(screen.getByText("4:30 PM, Stroke School"));
    await screen.findByText("Wed 23 Dec, 4:30 PM to 5:15 PM");
    await screen.findByText("Asthma, inhaler in bag");
    expect(screen.getByText("8 years old, Level 3")).toBeTruthy();
    expect(screen.getByText("Absent, parent informed")).toBeTruthy();
    fireEvent.press(screen.getByText("Directions"));
    expect(mockOpenURL).toHaveBeenCalledWith(expect.stringContaining("57%20Anchorvale%20Rd"));
  });

  it("a lesson ahead can't be marked yet; one the school cancelled gives its reason", async () => {
    await open();
    fireEvent.press(screen.getByLabelText("Thu 24, 1 lesson"));
    fireEvent.press(screen.getByText("4:30 PM, Little Fins"));
    expect(screen.getByText("You can mark this lesson on the day.")).toBeTruthy();
    expect(screen.queryByText("Mark attendance")).toBeNull();
    fireEvent.press(screen.getByLabelText("Close"));
    fireEvent.press(screen.getByLabelText("Sat 26, 1 lesson"));
    expect(screen.getByText("Cancelled")).toBeTruthy();
    fireEvent.press(screen.getByText("4:30 PM, Improvers"));
    expect(screen.getByText("Pool closed. Nothing to mark.")).toBeTruthy();
    expect(screen.queryByText("Mark attendance")).toBeNull();
  });

  it("today's lesson is marked from here, through the same save, and the week loads again", async () => {
    await open();
    fireEvent.press(screen.getByText("4:30 PM, Stroke School"));
    fireEvent.press(screen.getByText("Mark attendance"));
    fireEvent.press(await screen.findByLabelText("Isla Koh: Present"));
    fireEvent.press(screen.getByTestId("lesson-save"));
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect((repoMock.upsertAttendance.mock.calls[0][0] as any[]).map((r) => [r.student_id, r.status])).toEqual([["isla", "present"]]);
    expect(screen.queryByTestId("lesson-save")).toBeNull();
  });

  it("closing with marks not saved asks first; leaving writes nothing", async () => {
    await open();
    fireEvent.press(screen.getByText("4:30 PM, Stroke School"));
    fireEvent.press(screen.getByText("Mark attendance"));
    fireEvent.press(await screen.findByLabelText("Isla Koh: Present"));
    fireEvent.press(screen.getByLabelText("Close"));
    expect(confirms.map((c) => c.title)).toEqual(["Leave without saving?"]);
    expect(screen.getByTestId("lesson-save")).toBeTruthy();
    act(() => confirms[0].onConfirm());
    expect(screen.queryByTestId("lesson-save")).toBeNull();
    expect(writesIn()).toEqual([]);
  });

  it("Find a child: any part of a name, and the child's page opens with classes, last lessons and skills", async () => {
    when("fetchChild", async () => ({
      data: {
        id: "isla", full_name: "Isla Koh", date_of_birth: "2018-06-01", notes: "Asthma", tenant_id: "t",
        tenant_levels: { label: "Level 3", note: "Swims 25 m next", tenant_level_skills: [{ id: "k1", label: "Side breathing", sort_order: 1 }, { id: "k2", label: "Treading water", sort_order: 2 }] },
      },
      error: null,
    }));
    when("fetchChildClasses", async () => ({ data: [{ class_id: "stroke", classes: { title: "Stroke School", day_of_week: "wednesday", start_time: "16:30:00" } }], error: null }));
    when("fetchLastMarks", async () => ({
      data: [
        { session_date: "2026-12-16", attendance: [{ status: "absent" }] },
        { session_date: "2026-12-09", attendance: [{ status: "present" }] },
      ],
      error: null,
    }));
    when("fetchGradeScale", async () => ({ data: [{ id: "g1", rank: 1, label: "Trying" }, { id: "g2", rank: 2, label: "Got it" }], error: null }));
    when("fetchSkillProgress", async () => ({ data: [{ skill_id: "k1", grade_level_id: "g2" }], error: null }));
    await open();
    fireEvent.press(screen.getByLabelText("Find a child"));
    fireEvent.changeText(screen.getByLabelText("Child's name"), "KOH");
    expect(screen.queryByText("Owen Teo")).toBeNull();
    fireEvent.press(screen.getByText("Isla Koh"));
    await screen.findByText("From the parent's notes");
    expect(screen.getByText("Wed, 4:30 PM")).toBeTruthy();
    expect(screen.getByText("Present, absent")).toBeTruthy();
    expect(screen.getByText("1 of 2 done")).toBeTruthy();
    expect(screen.getByText("Got it")).toBeTruthy();
    expect(screen.getByText("Not yet")).toBeTruthy();
    expect(screen.getByText("The school sets these.")).toBeTruthy();
    expect(screen.getByText("Swims 25 m next")).toBeTruthy();
  });

  it.each(["fetchChildClasses", "fetchLastMarks", "fetchSkillProgress", "fetchGradeScale"] as const)(
    "%s failing is an error, never a child with no lessons or no skills",
    async (read) => {
      when("fetchChild", async () => ({
        data: { id: "isla", full_name: "Isla Koh", date_of_birth: null, notes: null, tenant_id: "t", tenant_levels: null },
        error: null,
      }));
      when(read, async () => ({ data: null, error: { message: "offline" } }));
      await open();
      fireEvent.press(screen.getByLabelText("Find a child"));
      fireEvent.press(screen.getByText("Isla Koh"));
      await screen.findByText("Could not load this child");
      expect(screen.queryByText(/No lessons marked yet|0 of/)).toBeNull();
    }
  );

  it("messages from parents that can't be loaded are said to be missing", async () => {
    mockNotLoaded = ["Messages from parents", "Public holidays"];
    await open();
    expect(screen.getByText("Messages from parents could not be loaded. Open this page again to retry.")).toBeTruthy();
    expect(screen.getByText("Public holidays could not be loaded. Open this page again to retry.")).toBeTruthy();
  });

  it("nobody matching says so with the word typed; a failed load is an error, not an empty week", async () => {
    await open();
    fireEvent.press(screen.getByLabelText("Find a child"));
    fireEvent.changeText(screen.getByLabelText("Child's name"), "zed");
    expect(screen.getByText('No one matches "zed"')).toBeTruthy();
    screen.unmount();
    mockFailed = true;
    mockLessons = [];
    render(<WeekScreen />);
    await screen.findByText("Your lessons could not be loaded");
    expect(screen.queryByText("No lessons")).toBeNull();
    fireEvent.press(screen.getByLabelText("Find a child"));
    expect(screen.getByText("Your children could not be loaded. Close this and try again.")).toBeTruthy();
    expect(screen.queryByText("Isla Koh")).toBeNull();
    expect(screen.queryByText("No children in your classes yet")).toBeNull();
    fireEvent.press(screen.getByLabelText("Close"));
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(mockLoad.mock.calls.length).toBeGreaterThanOrEqual(3));
  });
});
