import {
  groupByWeekday,
  weekdayLabel,
  WEEK_ORDER,
  type WeekdayGroup,
} from "./weekOrder";
import type { DayOfWeek } from "@/lib/lessonDates";

type Cls = { id: string; day_of_week: string };

const cls = (id: string, day: string): Cls => ({ id, day_of_week: day });
const dayOf = (c: Cls) => c.day_of_week;

const ONE_PER_DAY: Cls[] = WEEK_ORDER.map((d) => cls(d, d));

const days = (groups: WeekdayGroup<Cls>[]) => groups.map((g) => g.day);

describe("groupByWeekday — rotation", () => {
  it.each(WEEK_ORDER)("today=%s leads, and the week wraps from there", (today) => {
    const result = days(groupByWeekday(ONE_PER_DAY, dayOf, today));

    expect(result).toHaveLength(7);
    expect(result[0]).toBe(today);

    const start = WEEK_ORDER.indexOf(today);
    expect(result).toEqual([
      ...WEEK_ORDER.slice(start),
      ...WEEK_ORDER.slice(0, start),
    ]);
  });

  it("sunday-today wraps to the START of the week, not to alphabetical order", () => {
    const result = days(groupByWeekday(ONE_PER_DAY, dayOf, "sunday"));

    expect(result).toEqual([
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ]);
    expect(result).not.toEqual([...WEEK_ORDER].sort());
    expect(result[1]).not.toBe("friday");
  });

  it("marks exactly one group as today", () => {
    const groups = groupByWeekday(ONE_PER_DAY, dayOf, "thursday");
    expect(groups.filter((g) => g.isToday)).toHaveLength(1);
    expect(groups.find((g) => g.isToday)?.day).toBe("thursday");
  });

  it("marks NO group as today when the coach teaches nothing today", () => {
    const groups = groupByWeekday(
      [cls("a", "tuesday"), cls("b", "saturday")],
      dayOf,
      "sunday"
    );
    expect(groups.some((g) => g.isToday)).toBe(false);
    expect(days(groups)).toEqual(["tuesday", "saturday"]);
  });
});

describe("groupByWeekday — grouping", () => {
  it("omits days with no classes", () => {
    const groups = groupByWeekday(
      [cls("a", "tuesday"), cls("b", "tuesday"), cls("c", "saturday")],
      dayOf,
      "tuesday"
    );
    expect(days(groups)).toEqual(["tuesday", "saturday"]);
    expect(groups[0].items.map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("preserves input order within a day", () => {
    const groups = groupByWeekday(
      [cls("845", "saturday"), cls("930", "saturday"), cls("1100", "saturday")],
      dayOf,
      "saturday"
    );
    expect(groups[0].items.map((c) => c.id)).toEqual(["845", "930", "1100"]);
  });

  it("returns nothing for an empty list", () => {
    expect(groupByWeekday([], dayOf, "monday")).toEqual([]);
  });
});

describe("groupByWeekday — degraded inputs must not lose a class", () => {
  it("keeps a class whose weekday is not recognised, sorting it last", () => {
    const groups = groupByWeekday(
      [cls("good", "monday"), cls("odd", "someday")],
      dayOf,
      "monday"
    );
    expect(days(groups)).toEqual(["monday", "someday"]);
    expect(groups.flatMap((g) => g.items.map((c) => c.id))).toEqual([
      "good",
      "odd",
    ]);
  });

  it("falls back to plain week order when today is unknown", () => {
    const groups = groupByWeekday(ONE_PER_DAY, dayOf, null);
    expect(days(groups)).toEqual(WEEK_ORDER);
    expect(groups.some((g) => g.isToday)).toBe(false);
  });
});

describe("WEEK_ORDER", () => {
  it("is monday-first, matching the day_of_week enum", () => {
    expect(WEEK_ORDER).toEqual([
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ]);
  });

  it("is exhaustive over DayOfWeek", () => {
    const every: Record<DayOfWeek, true> = {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: true,
      sunday: true,
    };
    expect([...WEEK_ORDER].sort()).toEqual(Object.keys(every).sort());
  });
});

describe("weekdayLabel", () => {
  it("capitalises for display", () => {
    expect(weekdayLabel("monday")).toBe("Monday");
    expect(weekdayLabel("someday")).toBe("Someday");
    expect(weekdayLabel("")).toBe("");
  });
});
