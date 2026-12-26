import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { TimelineRow } from "@/lib/progressTimeline";
import { sampleFamily } from "./testing/sampleFamily";

const mockParams: { now: Record<string, string> } = { now: {} };
const mockPush = jest.fn();
let mockFocus: () => void = () => undefined;
let mockBlur: () => void = () => undefined;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams.now,
    useFocusEffect: (cb: () => void | (() => void)) =>
      useEffect(() => {
        mockFocus = () => {
          mockBlur = cb() ?? (() => undefined);
        };
        mockFocus();
        return () => mockBlur();
      }, [cb]),
  };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: a parent screen test reached the real supabase client");
});
jest.mock("@/lib/lessonDates", () => ({ ...jest.requireActual("@/lib/lessonDates"), todayInSg: () => "2026-12-23" }));
jest.mock("@/lib/timeOfDay", () => ({ ...jest.requireActual("@/lib/timeOfDay"), nowMinutesInSg: () => 600 }));

const mockStore = {
  session: { id: "me", fullName: "Mei Ling Tan", email: "meiling@swimsync.test", role: "parent" },
  showToast: jest.fn(),
  setPaymentsDue: jest.fn(),
};
jest.mock("@/store/useAppStore", () => ({
  useAppStore: Object.assign((pick: (s: unknown) => unknown) => pick(mockStore), { getState: () => ({ session: mockStore.session }) }),
}));

const mockDb: { rows: ReturnType<typeof sampleFamily>; invoices: null | (() => Promise<unknown>) } = { rows: sampleFamily(), invoices: null };
function mockOk(value: () => unknown) {
  return async () => ({ data: value(), error: null });
}
jest.mock("./dao/family.repo", () => ({
  PAST_LIMIT: 200,
  fetchParent: mockOk(() => mockDb.rows.parent),
  fetchSchools: mockOk(() => mockDb.rows.schools),
  fetchTrials: mockOk(() => mockDb.rows.trials),
  fetchMakeups: mockOk(() => mockDb.rows.makeups),
  fetchNotices: mockOk(() => mockDb.rows.notices),
  fetchChargeTerms: mockOk(() => mockDb.rows.terms),
  fetchHolidays: mockOk(() => mockDb.rows.holidays),
  fetchSessions: mockOk(() => mockDb.rows.sessions),
  fetchPastLessons: mockOk(() => mockDb.rows.past),
  fetchGradeScales: mockOk(() => mockDb.rows.scales),
  fetchSkillProgress: mockOk(() => mockDb.rows.progress),
  fetchClaims: mockOk(() => mockDb.rows.claims),
  fetchInvoices: async () => mockDb.invoices ? mockDb.invoices() : { data: mockDb.rows.invoices, error: null },
  fetchPackages: mockOk(() => mockDb.rows.packages),
  fetchProducts: mockOk(() => mockDb.rows.products),
  fetchCreditNotes: mockOk(() => mockDb.rows.credits),
  fetchRewards: mockOk(() => mockDb.rows.rewards),
  fetchSignupJoinCode: async () => ({ data: { id: "parent-1", signup_join_code: null } }),
}));
const mockTimeline = jest.fn();
const mockNew = jest.fn();
const mockSeen = jest.fn();
jest.mock("./dao/family.rpc", () => ({
  fetchLessonBilling: mockOk(() => false),
  fetchLiveBalances: mockOk(() => mockDb.rows.balances),
  fetchClassPrices: mockOk(() => mockDb.rows.prices),
  fetchLessonCoaches: mockOk(() => mockDb.rows.coaches),
  fetchTimeline: (...a: unknown[]) => mockTimeline(...a),
  fetchNewProgress: (...a: unknown[]) => mockNew(...a),
  markProgressSeen: (...a: unknown[]) => mockSeen(...a),
}));
jest.mock("./dao/family.api", () => ({ emailPackageRequest: jest.fn() }));

import Home from "@/app/(parent)/home/index";
import ChildPage from "@/app/(parent)/home/child/[id]";

const answer = (data: unknown) => ({ data, error: null });
const update = (n: number): TimelineRow => ({
  entry_key: `update:u${n}`, kind: "update", happened_on: "2026-10-26", words: `Words ${n}`, coach_name: "Lee", update_id: `u${n}`,
  update_status: null, update_version: null, is_mine: false, can_change: false, original_words: null, grade_changes: null,
  from_level: null, to_level: null, level_move: null,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => update(i + 1));
const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `u${from + i}`);
const settle = () => act(async () => {});
const focus = () => act(async () => mockFocus());
const leave = () => act(async () => mockBlur());
const press = (name: string) => act(async () => { fireEvent.press(screen.getByRole("button", { name })); });
const ava = () => mockDb.rows.parent.parent_students[0].students!;

const BROKEN: [string, () => unknown][] = [
  ["refused", () => Promise.resolve({ data: null, error: { message: "no" } })],
  ["offline", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["thrown before it is sent", () => { throw new Error("broken"); }],
  ["answered with rubbish", () => Promise.resolve({ data: 7, error: null })],
  ["never answered", () => new Promise(() => {})],
];

beforeEach(() => {
  jest.resetAllMocks();
  Object.assign(mockDb, { rows: sampleFamily(), invoices: null });
  mockParams.now = { id: "ava" };
  mockTimeline.mockResolvedValue(answer([]));
  mockNew.mockResolvedValue(answer([]));
  mockSeen.mockResolvedValue(answer(null));
});

async function open(Screen: React.ComponentType) {
  render(<Screen />);
  await settle();
}

describe("a family that owes S$160.00 is told so, whatever happens to progress", () => {
  it.each(BROKEN)("Home: the new-update line is %s", async (_name, reply) => {
    mockNew.mockImplementation(reply);
    await open(Home);
    expect(mockNew).toHaveBeenCalledTimes(1);
    expect(screen.getByText("S$160.00")).toBeTruthy();
    expect(screen.queryByText(/S\$0\.00/)).toBeNull();
    expect(screen.queryByText(/could not be loaded|out of date|New update/)).toBeNull();
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(1);
  });

  it.each(BROKEN)("the child's page: the timeline is %s", async (name, reply) => {
    mockTimeline.mockImplementation(reply);
    await open(ChildPage);
    expect(mockTimeline).toHaveBeenCalledTimes(1);
    expect(mockStore.setPaymentsDue).toHaveBeenLastCalledWith(1);
    expect(screen.getByText("Saturdays, 9:00 AM to 9:45 AM")).toBeTruthy();
    expect(screen.getByText("3 of 5 skills done")).toBeTruthy();
    expect(screen.getByText("Last lessons")).toBeTruthy();
    expect(screen.queryByText("This page could not be loaded")).toBeNull();
    expect(screen.queryAllByText("Progress could not be loaded.")).toHaveLength(name === "never answered" ? 0 : 1);
    expect(screen.queryAllByLabelText("Loading progress")).toHaveLength(name === "never answered" ? 1 : 0);
    expect(screen.queryByText("No updates yet.")).toBeNull();
    expect(mockSeen).not.toHaveBeenCalled();
  });

  it("neither one is asked for until the family's own page has loaded", async () => {
    mockDb.invoices = () => new Promise(() => {});
    render(<><Home /><ChildPage /></>);
    await settle();
    expect([mockNew.mock.calls.length, mockTimeline.mock.calls.length]).toEqual([0, 0]);
  });
});

describe("Progress on the child's page", () => {
  it("sits after the skills and before the last lessons, with no status tag", async () => {
    mockTimeline.mockResolvedValue(answer([update(1)]));
    await open(ChildPage);
    const heads = screen.getAllByRole("header").map((h) => h.props.children);
    expect(heads.slice(-3)).toEqual(["Level 3", "Progress", "Last lessons"]);
    expect(mockTimeline).toHaveBeenCalledWith("ava");
    expect(screen.getByText("26 Oct, Coach Lee")).toBeTruthy();
    expect(screen.getByText("Words 1")).toBeTruthy();
    expect(screen.queryByText(/shared|With the school/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Change|Show all/ })).toBeNull();
  });

  it("nothing yet says so, and tells the school nothing", async () => {
    await open(ChildPage);
    expect(screen.getByText("No updates yet.")).toBeTruthy();
    expect(mockSeen).not.toHaveBeenCalled();
  });

  it("Try again asks only for the timeline, and shows it", async () => {
    mockTimeline.mockResolvedValueOnce({ data: null, error: { message: "no" } }).mockResolvedValue(answer([update(1)]));
    await open(ChildPage);
    mockStore.setPaymentsDue.mockClear();
    await press("Try again");
    expect(screen.getByText("Words 1")).toBeTruthy();
    expect(screen.queryByText("Progress could not be loaded.")).toBeNull();
    expect(mockStore.setPaymentsDue).not.toHaveBeenCalled();
  });

  it("the newest 10, then Show all; 10 exactly need no button", async () => {
    mockTimeline.mockResolvedValue(answer(many(12)));
    await open(ChildPage);
    expect(screen.getAllByText(/^Words /)).toHaveLength(10);
    await press("Show all");
    expect(screen.getAllByText(/^Words /)).toHaveLength(12);
    expect(screen.queryByText("Show all")).toBeNull();
    screen.unmount();
    mockTimeline.mockResolvedValue(answer(many(10)));
    await open(ChildPage);
    expect(screen.queryByText("Show all")).toBeNull();
  });

  it("marks exactly the updates on screen as seen, once each time the timeline is read", async () => {
    const level: TimelineRow = { ...update(0), entry_key: "level:x", kind: "level", update_id: null, words: null, to_level: "Level 3", level_move: "placed" };
    mockTimeline.mockResolvedValue(answer([level, ...many(11)]));
    await open(ChildPage);
    expect(mockSeen.mock.calls).toEqual([["ava", ids(1, 9)]]);
    await press("Show all");
    expect(mockSeen.mock.calls.slice(1)).toEqual([["ava", ids(10, 11)]]);
    mockTimeline.mockReturnValueOnce(new Promise(() => {}));
    await leave();
    await focus();
    expect(mockTimeline).toHaveBeenCalledTimes(2);
    expect(mockSeen).toHaveBeenCalledTimes(2);
  });

  it("an update taken back and shared again with new words is marked again", async () => {
    mockTimeline.mockResolvedValue(answer([update(1)]));
    await open(ChildPage);
    await leave();
    mockTimeline.mockResolvedValue(answer([{ ...update(1), words: "New words" }]));
    await focus();
    expect(screen.getByText("New words")).toBeTruthy();
    expect(mockSeen.mock.calls).toEqual([["ava", ["u1"]], ["ava", ["u1"]]]);
  });

  it("a timeline that arrives behind another tab is marked only when the parent comes back", async () => {
    let release = (_: unknown) => {};
    mockTimeline.mockReturnValueOnce(new Promise((done) => { release = done; })).mockReturnValue(new Promise(() => {}));
    await open(ChildPage);
    await leave();
    await act(async () => release(answer([update(1)])));
    expect(screen.getByText("Words 1")).toBeTruthy();
    expect(mockSeen).not.toHaveBeenCalled();
    await focus();
    expect(mockSeen.mock.calls).toEqual([["ava", ["u1"]]]);
  });

  it.each(BROKEN.slice(0, 3))("marking as seen %s says nothing, and is tried again next time", async (_name, reply) => {
    mockTimeline.mockResolvedValueOnce(answer([update(1)])).mockReturnValue(new Promise(() => {}));
    mockSeen.mockImplementationOnce(reply);
    await open(ChildPage);
    expect(screen.getByText("Words 1")).toBeTruthy();
    expect(screen.queryByText(/could not/)).toBeNull();
    expect(mockStore.showToast).not.toHaveBeenCalled();
    await leave();
    await focus();
    expect(mockSeen.mock.calls).toEqual([["ava", ["u1"]], ["ava", ["u1"]]]);
  });

  it("a child who isn't this parent's is never asked about", async () => {
    mockParams.now = { id: "someone-else" };
    await open(ChildPage);
    expect(screen.getByText("This child could not be found")).toBeTruthy();
    expect(mockTimeline).not.toHaveBeenCalled();
  });

  it("a child no longer attending, at a school the family left, still has a page and a timeline", async () => {
    ava().is_active = false;
    ava().tenant_id = "old-school";
    mockTimeline.mockResolvedValue(answer([update(1)]));
    await open(ChildPage);
    expect(screen.getByText("No longer attending")).toBeTruthy();
    expect(screen.getByText("Words 1")).toBeTruthy();
    screen.unmount();
    mockTimeline.mockResolvedValue({ data: null, error: { code: "42501", message: "You can't see this child's progress." } });
    await open(ChildPage);
    expect(screen.getByText("No longer attending")).toBeTruthy();
    expect(screen.getByText("Progress could not be loaded.")).toBeTruthy();
  });
});

describe("New update on Home", () => {
  const news = (...who: string[]) => answer(who.map((student_id) => ({ student_id, new_updates: 2 })));

  it("one line per child, by their short name, and it opens that child's page", async () => {
    mockNew.mockResolvedValue(news("ben", "ava"));
    await open(Home);
    expect(screen.getAllByText(/^New update for/).map((t) => [t.props.children].flat().join(""))).toEqual(["New update for Ava", "New update for Ben"]);
    await press("New update for Ben");
    expect(mockPush).toHaveBeenCalledWith("/(parent)/home/child/ben");
  });

  it("goes once the update has been opened; a failed check keeps the last answer", async () => {
    mockNew.mockResolvedValue(news("ava"));
    await open(Home);
    mockNew.mockResolvedValue({ data: null, error: { message: "no" } });
    await focus();
    expect(screen.getByText("New update for Ava")).toBeTruthy();
    mockNew.mockResolvedValue(news());
    await focus();
    expect(screen.queryByText(/New update/)).toBeNull();
  });

  it("a slow old answer never brings a read line back", async () => {
    let release = (_: unknown) => {};
    mockNew.mockReturnValueOnce(new Promise((done) => { release = done; }));
    await open(Home);
    await focus();
    await act(async () => release(news("ava")));
    expect(screen.queryByText(/New update/)).toBeNull();
  });

  it("a child who is no longer in the family gets no line", async () => {
    mockNew.mockResolvedValue(news("someone-else"));
    await open(Home);
    expect(screen.queryByText(/New update/)).toBeNull();
  });
});
