import { exitHrefOf } from "./exitHref";

describe("exitHrefOf (characterisation)", () => {
  it("from=roster -> back to that class's roster", () => {
    expect(exitHrefOf("roster", "c1")).toBe("/(coach)/classes/c1/roster");
  });

  it("everything else falls to the default arm — Schedule (the safety net)", () => {
    for (const from of ["schedule", "today", "", undefined]) {
      expect(exitHrefOf(from, "c1")).toBe("/(coach)/schedule");
    }
  });
});
