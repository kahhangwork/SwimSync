import { expect, it } from "vitest";
import { distinctNames } from "./packageNames";

const pack = (name: string, lesson_count: number, rate_per_lesson?: number, validity_weeks = 12, no_expiry = false) =>
  ({ name, lesson_count, rate_per_lesson, validity_weeks, no_expiry });
const names = (...packages: ReturnType<typeof pack>[]) => distinctNames(packages).map((p) => p.name);

it("tells packages with the same name apart, and leaves the others alone", () => {
  expect(names(pack("Twin", 10, 30), pack("Solo", 5, 40), pack("Twin", 1, 35.5)))
    .toEqual(["Twin · 10 lessons at S$30.00, 12 weeks", "Solo", "Twin · 1 lesson at S$35.50, 12 weeks"]);
});

it("tells them apart by how long they last", () => {
  expect(names(pack("Twin", 10, 30, 1), pack("Twin", 10, 30, 12, true)))
    .toEqual(["Twin · 10 lessons at S$30.00, 1 week", "Twin · 10 lessons at S$30.00, no expiry"]);
});

it("numbers the ones that still read the same, and shows no price it was not given", () => {
  expect(names(pack("Twin", 10), pack("Twin", 10), pack("Twin", 5)))
    .toEqual(["Twin · 10 lessons, 12 weeks (1 of 2)", "Twin · 10 lessons, 12 weeks (2 of 2)", "Twin · 5 lessons, 12 weeks"]);
});
