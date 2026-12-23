import { expect, it } from "vitest";
import { classLabels } from "./useUpcomingTable";

const booking = (id: string, class_id: string, session_date: string, class_title = "Seahorses") =>
  ({ id, class_id, session_date, class_title, class_colour: null, student_id: id, student_name: id, marked: false });
const labelled = (rows: ReturnType<typeof booking>[]) => rows.map(classLabels(rows));

it("tells classes with one name apart by day, and by id only when the day is the same", () => {
  expect(labelled([booking("a", "c1", "2026-12-26"), booking("b", "c1", "2027-01-02")])).toEqual(["Seahorses", "Seahorses"]);
  expect(labelled([booking("a", "c1", "2026-12-26"), booking("b", "c2", "2026-12-28")])).toEqual(["Seahorses · Sat", "Seahorses · Mon"]);
  expect(labelled([booking("a", "c1", "2026-12-26"), booking("b", "c2", "2026-12-26")])).toEqual(["Seahorses · c1", "Seahorses · c2"]);
});

it("never makes a label that is another class's real name", () => {
  const rows = [booking("a", "c1", "2026-12-26"), booking("b", "c2", "2026-12-28"), booking("c", "c3", "2026-12-26", "Seahorses · Sat")];
  expect(new Set(labelled(rows)).size).toBe(3);
});

it("never gives one class two labels", () => {
  const rows = [booking("a", "c1", "2026-12-26"), booking("b", "c1", "2026-12-28"), booking("c", "c2", "2026-12-29")];
  expect(labelled(rows).slice(0, 2)).toEqual(["Seahorses · c1", "Seahorses · c1"]);
});
