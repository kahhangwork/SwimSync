import { renderHook } from "@testing-library/react-native";
import type { BacklogItem, WeekLesson } from "../types";
import { useScheduleSections } from "./useScheduleSections";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const TODAY = "2026-09-09";
const PAST = "2026-09-07";

function lesson(classId: string, date: string): WeekLesson {
  return {
    classId, date, startTime: "09:00", endTime: "10:00", title: classId, location: "Pool",
    locationId: null, sessionId: null, progress: "unmarked", summary: "", students: 2, guests: 0,
    role: "owner", cancelled: false,
  } as WeekLesson;
}

function nag(classId: string, date: string): BacklogItem {
  return { class_id: classId, class_title: classId, date, session_id: null, progress: "unmarked", summary: "" } as BacklogItem;
}

function sections(showsTodaySection: boolean, weekLessons: WeekLesson[], needsMarking: BacklogItem[]) {
  const { result } = renderHook(() =>
    useScheduleSections({ todayDate: TODAY, showsTodaySection, needsMarking, weekLessons, floor: null }),
  );
  const r = result.current;
  const key = (c: string, d: string) => `${c}:${d}`;
  return {
    today: r.todayLessons.map((l) => key(l.classId, l.date)),
    needs: r.visibleNeedsMarking.map((i) => key(i.class_id, i.date)),
    done: r.buckets.done.flatMap((g) => g.items.map((l) => key(l.classId, l.date))),
    comingUp: r.buckets.comingUp.flatMap((g) => g.items.map((l) => key(l.classId, l.date))),
  };
}

function placements(s: ReturnType<typeof sections>, k: string) {
  return (["today", "needs", "done", "comingUp"] as const).filter((name) => s[name].includes(k));
}

describe("§7.96 — every lesson renders in exactly one section, decided at render time", () => {
  it("this week: today's unmarked lesson is in TODAY only, never also in NEEDS MARKING", () => {
    const s = sections(true, [lesson("c1", TODAY)], [nag("c1", TODAY)]);
    expect(placements(s, `c1:${TODAY}`)).toEqual(["today"]);
  });

  it("another week: today's unmarked lesson stays in NEEDS MARKING — never in neither", () => {
    const s = sections(false, [], [nag("c1", TODAY)]);
    expect(placements(s, `c1:${TODAY}`)).toEqual(["needs"]);
  });

  it("an unmarked past lesson is a nag only, never also under DONE", () => {
    const s = sections(true, [lesson("c2", PAST)], [nag("c2", PAST)]);
    expect(placements(s, `c2:${PAST}`)).toEqual(["needs"]);
  });

  it("a marked past lesson is under DONE only", () => {
    const s = sections(true, [lesson("c3", PAST)], []);
    expect(placements(s, `c3:${PAST}`)).toEqual(["done"]);
  });
});
