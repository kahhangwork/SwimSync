import { sampleFamily, SCHOOL, TODAY } from "../testing/sampleFamily";
import { familyOf } from "./family";
import { checkedMisses, estimateAttendance } from "./lessonEstimates";
import { missText } from "./missText";
import type { Lesson } from "../types";

const family = familyOf(sampleFamily(), TODAY, 600, "Mei Ling Tan", "active");
const noHolidays = async () => ({ data: [], count: 0, error: null });
const ava = family.upcoming.find((l) => l.key === "ava:stroke:2026-12-26")!;
const ben = family.upcoming.find((l) => l.key === "ben:fins:2026-12-31")!;
const price = (l: Lesson) => ({ student_id: l.childId, class_id: l.cls.id, day: l.date, credit_id: null, price: 35 });
const miss = (l: Lesson) => ({
  class_id: l.cls.id, session_date: l.date, cost: "adhoc", deadline: "2026-12-26T05:00:00+08:00", notice_hours: 4, told_in_time: null,
});

it("siblings share a forecast even when the earlier mark is overdue, and another school's failure stays separate", async () => {
  const sibling = { ...ava, over: true };
  const other = { ...ben, childId: "cara", key: "cara:fins:2026-12-31", cls: { ...ben.cls, schoolId: "other" } };
  const shared = { ...family.packs[0], childId: null, left: 1 };
  const read = jest.fn(async (school: string) => {
    if (school !== SCHOOL) throw new Error("Offline");
    return { data: [price(ben), { ...price(ava), credit_id: shared.id }], error: null };
  });
  const actual = await estimateAttendance({ ...family, packs: [shared], upcoming: [sibling, ben, other] }, read, noHolidays);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledWith(SCHOOL, [
    { student: "ava", class: "stroke", day: "2026-12-26" }, { student: "ben", class: "fins", day: "2026-12-31" },
  ]);
  expect(actual.upcoming.map((l) => l.cost)).toEqual([{ from: "invoice", price: 35, month: "2026-12" }, { from: "ask" }]);
});

it("accepts 500 exact lesson keys and never splits an oversized household forecast", async () => {
  const all = Array.from({ length: 501 }, (_, i) => ({ ...ava, key: `ava:class-${i}:${ava.date}`, cls: { ...ava.cls, id: `class-${i}` } }));
  const first = all.slice(0, 500);
  const read = jest.fn(async () => ({ data: first.map(price).reverse(), error: null }));
  const result = await estimateAttendance({ ...family, upcoming: first }, read, noHolidays);
  expect(result.upcoming.filter((l) => l.cost?.from === "invoice")).toHaveLength(500);
  expect(checkedMisses(first, first.map(miss).reverse())?.costs.size).toBe(500);
  const tooMany = await estimateAttendance({ ...family, upcoming: all }, read, noHolidays);
  expect(read).toHaveBeenCalledTimes(1);
  expect(tooMany.upcoming.filter((l) => l.cost?.from === "ask")).toHaveLength(501);
  expect(checkedMisses(all, all.map(miss))).toBeNull();
});

it("rejects incomplete, duplicated and invalid funding rows across a school", async () => {
  for (const data of [
    [price(ava)], [price(ava), price(ava)], [price(ava), price(ben), price(ava)],
    [price(ava), { ...price(ben), student_id: "other" }],
    [price(ava), { ...price(ben), credit_id: "ava-pack" }], [price(ava), { ...price(ben), price: -5 }],
  ]) {
    const result = await estimateAttendance({ ...family, upcoming: [ava, ben] }, async () => ({ data, error: null }), noHolidays);
    expect(result.upcoming.map((l) => l.cost?.from)).toEqual(["ask", "ask"]);
  }
});

it("checks the deadline against the lesson, and notice evidence against what the family saw", () => {
  for (const override of [
    { cost: "unavailable" }, { class_id: "other" }, { deadline: null }, { deadline: "bad" },
    { deadline: "2026-12-27T05:00:00+08:00" }, { told_in_time: true }, { notice_hours: -1 },
  ]) {
    expect(checkedMisses([ava], [{ ...miss(ava), ...override }])).toBeNull();
  }
  const told = { ...ava, notice: { id: "notice", bySchool: false } };
  expect(checkedMisses([told], [miss(ava)])).toBeNull();
  const cost = checkedMisses([told], [{ ...miss(ava), told_in_time: true }])!.costs.get(ava.key)!;
  expect(missText(cost, Date.parse("2026-12-26T08:00:00+08:00"))).toContain("in time");
  const noNotice = checkedMisses([ava], [miss(ava)])!.costs.get(ava.key)!;
  const deadline = Date.parse(miss(ava).deadline);
  expect(missText(noNotice, deadline)).toContain("in the app by");
  expect(missText(noNotice, deadline + 1)).toContain("Past the");
});

it("keeps a continuing class visible on the holiday while excluding the cancelled lesson", async () => {
  const rows = sampleFamily();
  const date = "2027-01-02";
  rows.holidays.push({ tenant_id: SCHOOL, holiday_date: date });
  const current = familyOf(rows, TODAY, 600, "Family", "active");
  const group = current.upcoming.find(l => l.key === "ava:stroke:" + date);
  expect(group).toBeDefined();
  const other = { ...group!, key: "ava:other:" + date, cls: { ...group!.cls, id: "other" } };
  const result = await estimateAttendance({ ...current, upcoming: [group!, other] },
    async () => ({ data: [price(group!)], error: null }),
    async () => ({ data: [{ student_id: "ava", class_id: "other", session_date: date }], count: 1, error: null }));
  expect(result.upcoming.map(l => l.key)).toEqual([group!.key]);
});

it("does not reserve the last credit for an unmarked closure earlier this week", async () => {
  const missedDay = { ...ava, key: "ava:stroke:2026-12-19", date: "2026-12-19", over: true };
  const read = jest.fn(async () => ({ data: [price(ava)], error: null }));
  const holidays = jest.fn(async () => ({ data: [{ student_id: "ava", class_id: "stroke", session_date: missedDay.date }], count: 1, error: null }));
  await estimateAttendance({ ...family, upcoming: [missedDay, ava] }, read, holidays);
  expect(holidays).toHaveBeenCalledWith(["ava"], missedDay.date, ava.date);
  expect(read).toHaveBeenCalledWith(SCHOOL, [{ student: "ava", class: "stroke", day: ava.date }]);
});
