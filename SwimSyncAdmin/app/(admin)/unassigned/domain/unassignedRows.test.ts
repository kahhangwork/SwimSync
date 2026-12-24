
import { describe, expect, it } from "vitest";
import {
  capitalize,
  formatTime,
  toClassOptions,
  toCoaches,
} from "./unassignedRows";

describe("unassigned domain — pure helpers", () => {
  it("formats 24h time to 12h am/pm", () => {
    expect(formatTime("09:30")).toBe("9:30 AM");
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatTime("12:00")).toBe("12:00 PM");
    expect(formatTime("18:45")).toBe("6:45 PM");
  });

  it("capitalizes the first letter", () => {
    expect(capitalize("monday")).toBe("Monday");
  });

  it("maps coaches, defaulting a missing name to Unknown", () => {
    expect(toCoaches([{ id: "c1", profiles: { full_name: "Coach A", email: "a@x.test" } }, { id: "c2", profiles: null }])).toEqual([
      { id: "c1", full_name: "Coach A", email: "a@x.test" },
      { id: "c2", full_name: "Unknown" },
    ]);
  });

  it("maps class options and counts only active enrolments", () => {
    const out = toClassOptions([
      { id: "cl1", title: "Fish", day_of_week: "monday", start_time: "09:00", student_class_enrolments: [{ id: "e1", is_active: true }, { id: "e2", is_active: false }] },
    ]);
    expect(out[0]).toMatchObject({ id: "cl1", title: "Fish", student_count: 1 });
  });
});
