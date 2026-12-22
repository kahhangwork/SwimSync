import { expect, it } from "vitest";
import { distinctNames } from "./packageNames";

const pack = (name: string, lesson_count: number, rate_per_lesson: number) => ({ name, lesson_count, rate_per_lesson });

it("tells packages with the same name apart, and leaves the others alone", () => {
  expect(distinctNames([pack("Twin", 10, 30), pack("Solo", 5, 40), pack("Twin", 1, 35.5)]).map((p) => p.name))
    .toEqual(["Twin · 10 lessons at S$30.00", "Solo", "Twin · 1 lesson at S$35.50"]);
});
