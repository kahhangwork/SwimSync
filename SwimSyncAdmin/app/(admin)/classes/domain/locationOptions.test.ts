import { describe, it, expect } from "vitest";
import { formLocationOptions } from "./locationOptions";

describe("formLocationOptions", () => {
  const active = { id: "a", name: "Active", archived_at: null };
  const active2 = { id: "b", name: "Beta", archived_at: null };
  const archived = { id: "z", name: "Gone", archived_at: "2026-08-24T00:00:00Z" };

  it("offers only the non-archived locations for a new/normal class", () => {
    expect(formLocationOptions([active, active2, archived], "a")).toEqual([
      active,
      active2,
    ]);
  });

  it("adds the selected archived location, first, so a reactivated class shows its value", () => {
    expect(formLocationOptions([active, active2, archived], "z")).toEqual([
      archived,
      active,
      active2,
    ]);
  });

  it("does not duplicate the selected location when it is still active", () => {
    expect(formLocationOptions([active, active2], "a")).toEqual([active, active2]);
  });

  it("returns only the active ones when nothing is selected", () => {
    expect(formLocationOptions([active, archived], "")).toEqual([active]);
  });
});
