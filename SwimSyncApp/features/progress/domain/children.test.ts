import { lateTag, studentSections, toChild, type ChildRow } from "./children";

const row = (over: Partial<ChildRow> = {}): ChildRow => ({
  student_id: "ava",
  full_name: "Ava Sample",
  date_of_birth: "2019-03-01",
  level_label: "Dolphin",
  classes: [{ id: "c1", title: "Dolphins", day_of_week: "monday", start_time: "16:00:00" }],
  last_update_on: "2026-10-26",
  due_on: "2026-11-26",
  days_late: 28,
  can_write: true,
  needs_review: true,
  ...over,
});
const child = (over: Partial<ChildRow> = {}) => toChild(row(over), "2026-12-24");

it.each([
  [null, null],
  [-1, null],
  [0, { label: "Due today", tone: "neutral" }],
  [1, { label: "1 day late", tone: "warning" }],
  [13, { label: "13 days late", tone: "warning" }],
  [14, { label: "2 weeks late", tone: "warning" }],
  [20, { label: "2 weeks late", tone: "warning" }],
  [28, { label: "4 weeks late", tone: "warning" }],
])("%s days late reads as %j", (days, tag) => {
  expect(lateTag(days)).toEqual(tag);
});

it("a child's row says who, which classes and when the last update was", () => {
  const two = [
    { id: "c1", title: "Dolphins", day_of_week: "monday", start_time: "16:00:00" },
    { id: "c2", title: "Saturday Squad", day_of_week: "saturday", start_time: "09:05:00" },
  ];
  expect(child({ classes: two })).toMatchObject({
    firstName: "Ava",
    about: "Age 7. Dolphins, Mon 4:00 PM. Saturday Squad, Sat 9:05 AM",
    classLines: ["Dolphins, Mon 4:00 PM", "Saturday Squad, Sat 9:05 AM"],
    lastUpdate: "Last update 26 Oct",
  });
  expect(child({ last_update_on: null }).lastUpdate).toBe("No update yet");
  expect(child({ last_update_on: "2025-10-26" }).lastUpdate).toBe("Last update 26 Oct 2025");
  expect(child({ date_of_birth: null }).about).toBe("Age not known. Dolphins, Mon 4:00 PM");
});

describe("the two parts of the list", () => {
  const all = [
    child(),
    child({ student_id: "emma", full_name: "Emma Sample", days_late: 0 }),
    child({ student_id: "chloe", full_name: "Chloe Avalon", days_late: -3 }),
  ];
  const names = (query: string) => {
    const s = studentSections(all, query);
    return [s.due.map((c) => c.id), s.others.map((c) => c.id), s.nobody];
  };

  it("keeps the database's order, and a search covers both parts", () => {
    expect(names("")).toEqual([["ava", "emma"], ["chloe"], null]);
    expect(names(" AVA ")).toEqual([["ava"], ["chloe"], null]);
    expect(names("zed ")).toEqual([[], [], 'No one matches "zed"']);
  });

  it("is one list when nobody is due or the setting is off", () => {
    expect(studentSections([child({ due_on: null, days_late: null })], "")).toMatchObject({ split: false, due: [] });
    expect(studentSections([], "").nobody).toBe("No children in your classes yet");
  });
});
