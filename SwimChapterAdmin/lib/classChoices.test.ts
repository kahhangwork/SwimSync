import { expect, it } from "vitest";
import { choiceError, classChoices, isAmbiguous } from "./classChoices";

const slot = (id: string, title: string, day_of_week = "monday", start_time = "09:00:00", coach_name?: string) =>
  ({ id, title, day_of_week, start_time, coach_name });

it("orders by title and leaves unique titles bare", () => {
  expect(classChoices([slot("a", "Sharks"), slot("b", "Dolphins 10"), slot("c", "Dolphins 2")])).toEqual([
    { id: "c", label: "Dolphins 2", ambiguous: false },
    { id: "b", label: "Dolphins 10", ambiguous: false },
    { id: "a", label: "Sharks", ambiguous: false },
  ]);
});

it("adds the schedule to repeated titles, in week then time order", () => {
  expect(classChoices([
    slot("a", "squad ", "saturday"), slot("b", "Squad", "monday", "17:30:00"), slot("c", "Squad"), slot("d", "Other"),
  ]).map(c => [c.id, c.label, c.ambiguous])).toEqual([
    ["d", "Other", false],
    ["c", "Squad · Mon 9:00 AM", false],
    ["b", "Squad · Mon 5:30 PM", false],
    ["a", "squad  · Sat 9:00 AM", false],
  ]);
});

it("marks only the classes that still match, and uses the coach when it is known", () => {
  const twins = [slot("a", "Squad"), slot("b", "Squad"), slot("c", "Squad", "sunday")];
  const choices = classChoices(twins);
  expect(["a", "b", "c", "gone"].map(id => isAmbiguous(choices, id))).toEqual([true, true, false, false]);
  expect(classChoices([slot("a", "Squad", "monday", "09:00:00", "Ana"), slot("b", "Squad", "monday", "09:00:00", "Bo")]))
    .toEqual([
      { id: "a", label: "Squad · Mon 9:00 AM · Ana", ambiguous: false },
      { id: "b", label: "Squad · Mon 9:00 AM · Bo", ambiguous: false },
    ]);
});

it("treats composed and decomposed accents as the same title", () => {
  const twins = [slot("a", "Caf\u00e9"), slot("b", "Cafe\u0301")];
  expect(classChoices(twins).map(c => c.ambiguous)).toEqual([true, true]);
  expect(classChoices([twins[0], { ...twins[1], day_of_week: "sunday" }]).map(c => c.label.normalize()))
    .toEqual(["Café · Mon 9:00 AM", "Café · Sun 9:00 AM"]);
});

it("treats titles that differ only by invisible characters as the same", () => {
  expect(classChoices([slot("a", "Squad"), slot("b", "Squad\u200b")]).map(c => c.ambiguous)).toEqual([true, true]);
});

it("accepts only a class that is listed and distinct", () => {
  const choices = classChoices([slot("a", "Squad"), slot("b", "Squad"), slot("c", "Other")]);
  expect(choiceError(choices, "c")).toBeNull();
  expect(choiceError(choices, "a")).toMatch(/identical/);
  expect(choiceError([], "c")).toMatch(/choose a class/i);
});
