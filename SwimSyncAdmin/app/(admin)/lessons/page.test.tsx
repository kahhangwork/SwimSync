import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { addDays, rangeForView } from "@/lib/calendarLessons";
import { dayOfWeekOf, formatSgDate, todayInSg } from "@/lib/lessonDates";
import type { CalendarData } from "./dao/lessons.repo";

const repo = vi.hoisted(() => ({
  loadCalendarData: vi.fn(), fetchMarkableFloor: vi.fn(), fetchUnmarkedLessonCount: vi.fn(),
}));
const nav = vi.hoisted(() => ({ query: "", go: (_href: string) => {} }));
vi.mock("./dao/lessons.repo", () => repo);
vi.mock("next/navigation", async () => {
  const { useState } = await import("react");
  return {
    useRouter: () => ({ replace: (href: string) => nav.go(href) }),
    usePathname: () => "/lessons",
    useSearchParams: () => {
      const [query, setQuery] = useState(nav.query);
      nav.go = (href) => setQuery(href.split("?")[1] ?? "");
      return new URLSearchParams(query);
    },
  };
});
const access = vi.hoisted(() => ({ operations: "edit" }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ tenantId: "t1", perms: { levels: access } }) }));

import LessonsPage from "./page";

const today = todayInSg();
const yesterday = addDays(today, -1);
const floor = addDays(today, -90);
const week = rangeForView("week", today);
const needs = { from: floor, to: today };

const data = (over: Partial<CalendarData> = {}): CalendarData => ({
  classes: [], sessions: [], enrolments: [], bookings: [], attendance: [], notices: [], substitutes: [], classRates: [],
  shadows: [], absences: [], coachNames: new Map(), holidays: [], coachOptions: [], ...over,
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function open(query = "") {
  nav.query = query;
  const view = render(<LessonsPage />);
  await flush();
  return view;
}
const shown = () =>
  ["Whole week", /^Need marking/].filter((name) => screen.queryByRole("button", { name, pressed: true })).map(String);
const ranges = () => repo.loadCalendarData.mock.calls.map(([range]) => range);
const NEEDS = [String(/^Need marking/)];

const shortDay = (d: string) =>
  `${formatSgDate(d, { weekday: "short" })} ${formatSgDate(d, { day: "numeric", month: "short", year: d.slice(0, 4) === todayInSg().slice(0, 4) ? undefined : "numeric" })}`;

beforeEach(() => {
  access.operations = "edit";
  vi.clearAllMocks();
  repo.fetchMarkableFloor.mockResolvedValue(floor);
  repo.fetchUnmarkedLessonCount.mockResolvedValue(3);
  repo.loadCalendarData.mockResolvedValue({ ok: true, data: data() });
});

it("opens on what needs marking when there are lessons to mark", async () => {
  await open();
  expect(shown()).toEqual(NEEDS);
  expect(ranges().at(-1)).toEqual(needs);
  expect(ranges()).not.toContainEqual(week);
});

it.each([["none to mark", 0], ["the count can't be read", null]])("opens on the week when %s", async (_why, count) => {
  repo.fetchUnmarkedLessonCount.mockResolvedValue(count);
  await open();
  expect(shown()).toEqual(["Whole week"]);
  expect(ranges()).toEqual([week]);
});

it.each([
  ["mode=week", ["Whole week"], week],
  [`date=${addDays(today, -28)}`, ["Whole week"], rangeForView("week", addDays(today, -28))],
  ["mode=needs", NEEDS, needs],
])("?%s decides the view, whatever the count", async (query, view, range) => {
  repo.fetchUnmarkedLessonCount.mockResolvedValue(query === "mode=needs" ? 0 : 3);
  await open(query);
  expect(shown()).toEqual(view);
  expect(ranges().at(-1)).toEqual(range);
});

it("shows only Loading, and reads no lessons, until the count is known", async () => {
  let answer = (_n: number) => {};
  repo.fetchUnmarkedLessonCount.mockReturnValueOnce(new Promise<number>((resolve) => { answer = resolve; }));
  await open();
  screen.getByText("Loading…");
  expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
  expect(repo.loadCalendarData).not.toHaveBeenCalled();
  answer(3);
  await flush();
  expect(shown()).toEqual(NEEDS);
  expect(ranges()).toEqual([needs]);
});

it("stays on Whole week once pressed", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Whole week" }));
  await flush();
  await flush();
  expect(shown()).toEqual(["Whole week"]);
  expect(ranges().at(-1)).toEqual(week);
  screen.getByRole("button", { name: "Need marking (3)" });
});

it.each([[3, 0, NEEDS], [0, 3, ["Whole week"]]])("does not flip when the count goes from %i to %i", async (first, later, view) => {
  repo.fetchUnmarkedLessonCount.mockResolvedValue(later).mockResolvedValueOnce(first);
  await open();
  await flush();
  expect(repo.fetchUnmarkedLessonCount.mock.calls.length).toBeGreaterThan(1);
  expect(shown()).toEqual(view);
});

it("decides again from the latest count when the tab is pressed from a chosen view", async () => {
  repo.fetchUnmarkedLessonCount.mockResolvedValue(0).mockResolvedValueOnce(3);
  await open();
  expect(shown()).toEqual(NEEDS);
  fireEvent.click(screen.getByRole("button", { name: /^Need marking/ }));
  await flush();
  act(() => nav.go("/lessons"));
  await flush();
  expect(shown()).toEqual(["Whole week"]);
});

it("never says all is marked when the count can't be checked", async () => {
  repo.fetchUnmarkedLessonCount.mockResolvedValueOnce(3).mockResolvedValue(null);
  await open("mode=needs");
  await flush();
  expect(screen.getByRole("alert").textContent).toMatch(/could not be checked/);
  expect(screen.queryByText(/Everything up to today is marked/)).toBeNull();
});

it("never says all is marked while the count says otherwise", async () => {
  await open("mode=needs");
  expect(screen.getByRole("alert").textContent).toBe("3 lessons still need marking, but the list could not show them. Reload to try again.");
  expect(screen.queryByText(/Everything up to today is marked/)).toBeNull();
});

it.each([
  ["mode=needs", "Everything up to today is marked. Nothing needs attention."],
  ["mode=week", "No lessons in this week."],
])("?%s with no lessons says so beside the drawing", async (query, sentence) => {
  repo.fetchUnmarkedLessonCount.mockResolvedValue(0);
  const { container } = await open(query);
  expect(screen.getByText(sentence).closest("div")!.parentElement!.querySelector("svg[viewBox='0 0 180 120']")).toBeTruthy();
  expect(container.textContent).not.toContain("match these filters");
});

it.each(["mode=needs&location=Pool+B", "mode=week&coach=c9"])("?%s says nothing matches, never that all is marked", async (query) => {
  await open(query);
  screen.getByText("No lessons match these filters.");
  expect(screen.queryByText(/Everything up to today is marked|No lessons in this week/)).toBeNull();
});

const busyWeek = () => {
  const day_of_week = dayOfWeekOf(yesterday)!;
  return data({
    classes: [{ id: "a", title: "Dolphins A", day_of_week, colour: "rose", coach_id: "k1", start_time: "17:00:00", end_time: "18:00:00",
      location_name: "Pool A", capacity: 6, category_default_capacity: null, is_active: true, deactivated_at: null }],
    sessions: [{ id: "s", class_id: "a", session_date: yesterday, off_schedule_reason: null }],
    enrolments: [{ student_id: "x", class_id: "a", enrolled_at: `${yesterday}T00:00:00+08:00`, unenrolled_at: null, full_name: "x" }],
    classRates: [{ class_id: "a", paid_coach_id: "k1", effective_from: floor }],
  });
};

it("says how many are missing when only some are listed", async () => {
  repo.loadCalendarData.mockResolvedValue({ ok: true, data: busyWeek() });
  await open("mode=needs");
  expect(screen.getAllByTestId("lesson-row")).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toBe(
    "Not everything is listed. 2 more lessons still need marking, but the list could not show them. Reload to try again.");
});

it("shows no lessons from the last view beside a failed load", async () => {
  repo.loadCalendarData.mockResolvedValueOnce({ ok: true, data: busyWeek() }).mockResolvedValue({ ok: false, error: "offline" });
  await open("mode=needs");
  fireEvent.click(screen.getByRole("button", { name: "Whole week" }));
  await flush();
  expect(screen.getByRole("alert").textContent).toBe("Could not load lessons: offline");
  expect(screen.queryAllByTestId("lesson-row")).toEqual([]);
});

it("a lesson row shows the class, when, coach, place, seats, marks and a Mark button", async () => {
  const lesson = { coach_id: "k1", start_time: "17:00:00", end_time: "18:00:00", location_name: "Pool A", capacity: 6,
    category_default_capacity: null, is_active: true, deactivated_at: null };
  const day_of_week = dayOfWeekOf(yesterday)!;
  const enrolled = (student_id: string) =>
    ({ student_id, class_id: "a", enrolled_at: `${floor}T00:00:00+08:00`, unenrolled_at: null, full_name: student_id });
  repo.loadCalendarData.mockResolvedValue({ ok: true, data: data({
    classes: [{ ...lesson, id: "a", title: "Dolphins A", day_of_week, colour: "rose" }],
    sessions: [{ id: "s", class_id: "a", session_date: yesterday, off_schedule_reason: null }],
    enrolments: [enrolled("x"), enrolled("y")],
    attendance: [{ lesson_session_id: "s", student_id: "x", status: "present" }],
    classRates: [{ class_id: "a", paid_coach_id: "k1", effective_from: floor }],
    coachNames: new Map([["k1", "Marcus Lee"]]),
  }) });
  await open("mode=needs");
  const row = screen.getAllByTestId("lesson-row").find((r) => r.textContent!.includes(shortDay(yesterday)))!;
  const cells = [...row.querySelectorAll("td")].map((cell) => cell.textContent);
  expect(cells).toEqual(["Dolphins A", `${shortDay(yesterday)}, 5:00 PM`, "Marcus Lee", "Pool A", "2 of 6", "1 of 2", "Partly marked", "Mark"]);
  expect(row.querySelector(".bg-rose-500")).toBeTruthy();
  expect(row.querySelector<HTMLElement>("[style]")!.style.width).toBe("50%");
  expect(within(row).getByRole("link").getAttribute("href")).toBe(`/lessons/a/${yesterday}`);
  screen.getByText(/^These hold up .+ billing$/);
});

it("offers Open, not Mark, on a lesson too old to be marked", async () => {
  const week = busyWeek();
  week.enrolments = week.enrolments.map((e) => ({ ...e, enrolled_at: "2019-12-01T00:00:00+08:00" }));
  repo.loadCalendarData.mockResolvedValue({ ok: true, data: week });
  await open("mode=week&date=2020-01-06");
  const links = screen.getAllByTestId("lesson-row").map((r) => within(r).getByRole("link").textContent);
  expect(links).toEqual(["Open"]);
  screen.getByText("Not marked");
});

it("offers Open, not Mark, to a role that can only look", async () => {
  access.operations = "view";
  repo.loadCalendarData.mockResolvedValue({ ok: true, data: busyWeek() });
  await open("mode=needs");
  screen.getByRole("link", { name: /^Open Dolphins A/ });
  expect(screen.queryByRole("link", { name: /^Mark/ })).toBeNull();
});
