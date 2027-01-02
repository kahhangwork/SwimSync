import { describe, expect, it } from "vitest";
import { mapClasses, mapCoaches, substituteChoices } from "./substituteRows";


describe("mapClasses", () => {
  it("flattens an object embed", () => {
    const rows = [
      { id: "c1", title: "Dolphins", day_of_week: 1, coach_id: "co1", is_active: true, coaches: { id: "co1", profiles: { full_name: "Ana" } } },
    ];
    expect(mapClasses(rows as any)).toEqual([
      { id: "c1", title: "Dolphins", day_of_week: 1, coach_id: "co1", coach_name: "Ana", is_active: true },
    ]);
  });

  it("flattens an array embed and falls back to Unknown coach", () => {
    const rows = [
      { id: "c2", title: "Sharks", day_of_week: 3, coach_id: "co2", is_active: false, coaches: [{ id: "co2", profiles: [{ full_name: "Bo" }] }] },
      { id: "c3", title: "Rays", day_of_week: 5, coach_id: "co3", is_active: true, coaches: null },
    ];
    const out = mapClasses(rows as any);
    expect(out[0].coach_name).toBe("Bo");
    expect(out[0].is_active).toBe(false);
    expect(out[1].coach_name).toBe("Unknown coach");
  });
});

describe("mapCoaches", () => {
  it("flattens either embed shape with a fallback", () => {
    const rows = [
      { id: "co1", disabled_at: null, profiles: { full_name: "Ana" } },
      { id: "co2", disabled_at: null, profiles: [{ full_name: "Bo" }] },
      { id: "co3", disabled_at: null, profiles: null },
    ];
    expect(mapCoaches(rows)).toEqual([
      { id: "co1", name: "Ana" },
      { id: "co2", name: "Bo" },
      { id: "co3", name: "Unknown coach" },
    ]);
  });
});

it("tells repeated titles apart by schedule, then coach, and keeps retired classes distinct", () => {
  const row = { title: "Squad", day_of_week: "friday" as const, start_time: "09:00:00", coach_id: "k", is_active: true };
  expect(substituteChoices([
    { ...row, id: "c1", coach_name: "Bo" }, { ...row, id: "c2", coach_name: "Ana" },
    { ...row, id: "c3", coach_name: "Ana", is_active: false },
  ])).toEqual([
    { id: "c1", label: "Squad · Fri 9:00 AM · Bo", ambiguous: false },
    { id: "c2", label: "Squad · Fri 9:00 AM · Ana", ambiguous: false },
    { id: "c3", label: "Squad (retired)", ambiguous: false },
  ]);
});
