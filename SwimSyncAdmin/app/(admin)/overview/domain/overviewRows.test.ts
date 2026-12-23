import { expect, it } from "vitest";
import type { OverviewRow } from "../types";
import { familiesBehind } from "./overviewRows";

const row = (owed: number, overdue = 0) => ({ owed, overdue }) as OverviewRow;

it("counts the families only when the rows on the page add up to the card's amount", () => {
  const rows = [row(0.1), row(0.2, 0.2), row(0)];
  expect(familiesBehind(rows, "owed", 0.3)).toBe(2);
  expect(familiesBehind(rows, "overdue", 0.2)).toBe(1);
  expect(familiesBehind(rows, "owed", 10.3)).toBeNull();
});
