import { expect, it } from "vitest";
import { childLabels, labelBookings } from "./childLabels";

const child = (id: string, full_name: string, date_of_birth: string | null = null) => ({ id, full_name, date_of_birth });
const labels = (...children: ReturnType<typeof child>[]) => [...childLabels(children).values()];

it("adds a birthday only to a name two children share, whatever its case or spacing", () => {
  expect(labels(child("a", "Ethan Tan", "2019-02-03"), child("b", "ethan  tan ", "2020-11-30"), child("c", "Mia", "2018-01-01")))
    .toEqual(["Ethan Tan · born 3 Feb 2019", "ethan  tan · born 30 Nov 2020", "Mia"]);
});

it("says when a namesake has no birthday", () => {
  expect(labels(child("a", "Ethan Tan", "2019-02-03"), child("b", "Ethan Tan")))
    .toEqual(["Ethan Tan · born 3 Feb 2019", "Ethan Tan · no birthday"]);
});

it("falls back to the ID when the birthday matches too", () => {
  expect(labels(child("a", "Ethan Tan"), child("b", "Ethan Tan"))).toEqual(
    ["Ethan Tan · no birthday · a", "Ethan Tan · no birthday · b"]);
});

it("does not treat one child listed twice as two children", () => {
  expect(labels(child("a", "Ethan Tan", "2019-02-03"), child("a", "Ethan Tan", "2019-02-03"))).toEqual(["Ethan Tan"]);
});

const booking = (id: string, student_id: string, student_name: string, date_of_birth?: string | null) =>
  ({ id, student_id, student_name, date_of_birth });

it("labels a booked child whose namesake has no booking, and leaves a child booked twice alone", () => {
  const rows = [booking("b1", "a", "Ethan Tan", "2019-02-03"), booking("b2", "a", "Ethan Tan", "2019-02-03")];
  const names = (others: ReturnType<typeof child>[]) => labelBookings(rows, others).map((r) => r.student_name);
  expect(names([])).toEqual(["Ethan Tan", "Ethan Tan"]);
  expect(names([child("a", "Ethan Tan", "2019-02-03"), child("b", "Ethan Tan")]))
    .toEqual(["Ethan Tan · born 3 Feb 2019", "Ethan Tan · born 3 Feb 2019"]);
});

it("tells booked namesakes apart without the wider list, and never labels a child it cannot read", () => {
  const rows = [booking("b1", "a", "Ethan Tan", null), booking("b2", "b", "Ethan Tan", "2020-11-30"),
    booking("b3", "", "—"), booking("b4", "", "—")];
  expect(labelBookings(rows, []).map((r) => r.student_name))
    .toEqual(["Ethan Tan · no birthday", "Ethan Tan · born 30 Nov 2020", "—", "—"]);
});
