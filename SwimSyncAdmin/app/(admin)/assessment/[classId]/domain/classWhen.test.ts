import { expect, it } from "vitest";
import { classWhen } from "./classWhen";

it("gives the day, time and place, and leaves out what is not set", () => {
  expect(classWhen({ day_of_week: "saturday", start_time: "14:30:00", location: "Buona Vista" })).toBe("Sat 2:30 PM · Buona Vista");
  expect(classWhen({ day_of_week: "sunday", start_time: null, location: null })).toBe("Sun");
});
