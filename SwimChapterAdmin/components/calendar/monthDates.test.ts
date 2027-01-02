import { expect, it } from "vitest";
import { monthDates } from "./monthDates";

it("keeps whole weeks that hold a day of the month, and no others", () => {
  const december = monthDates("2026-12-23");
  expect([december.length, december[0], december[34]]).toEqual([35, "2026-11-30", "2027-01-03"]);
  expect(monthDates("2026-08-10")).toHaveLength(42);
});
