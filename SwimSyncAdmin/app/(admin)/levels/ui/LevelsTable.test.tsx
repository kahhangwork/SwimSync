import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { useLevels } from "../domain/useLevels";
import { LevelsTable } from "./LevelsTable";

let read: Mock;
let choices: Mock;
vi.mock("../dao/levels.repo", () => ({
  fetchLevelPage: (...args: unknown[]) => read(...args),
  fetchLevelChoices: (...args: unknown[]) => choices(...args),
  loadGradeScale: async () => ({ data: [] }),
}));

const rows = Array.from({ length: 51 }, (_, i) => ({
  id: String(i), label: "Rung " + i, sort_order: 51 - i, note: null, skills: [], student_count: 0, inactive_count: 1,
}));
const page = { total: 51, scopeTotal: 51, revision: "a".repeat(64), offset: 0, summary: { nextOrder: 52 } };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function Table() {
  return <LevelsTable l={useLevels()} />;
}
beforeEach(() => {
  read = vi.fn().mockImplementation(async ({ offset }) => ({ ...page, offset, rows: rows.slice(offset, offset + 50) }));
  choices = vi.fn().mockResolvedValue({ ...page, rows: [], total: 0 });
});

it("pages in server order and resets the offset on literal search", async () => {
  render(<Table />);
  await screen.findByText("1–50 of 51");
  expect(within(screen.getAllByRole("row")[1]).getByText("Rung 0")).toBeTruthy();
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByTitle(/0 active. 1 former student/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search levels"), { target: { value: "%_," } });
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ search: "%_,", offset: 0 }));
});

it("offers all five filters and loads skill choices", async () => {
  render(<Table />);
  await screen.findByText("Rung 0");
  click("Filters");
  expect(screen.getAllByRole("option").map(option => option.getAttribute("value")).sort())
    .toEqual(["label", "note", "skills", "sort_order", "student_count"]);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "skills" } });
  await waitFor(() => expect(choices.mock.lastCall?.[1]).toBe("skills"));
});

it("hides stale rows during server sorting and on failure, then retries the same sort", async () => {
  render(<Table />);
  await screen.findByText("Rung 0");
  let fail!: (reason: Error) => void;
  read.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  click("Note");
  expect(read.mock.lastCall?.[0].sort.key).toBe("note");
  expect(screen.queryByText("Rung 0")).toBeNull();
  fail(new Error("offline"));
  await screen.findByRole("alert");
  expect(screen.queryByText("Rung 0")).toBeNull();
  expect(screen.queryByText("No levels yet")).toBeNull();
  click("Retry");
  await screen.findByText("Rung 0");
  expect(read.mock.lastCall?.[0].sort.key).toBe("note");
});

it("offers retry when the page read fails with an empty message", async () => {
  read.mockRejectedValueOnce(new Error(""));
  render(<Table />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByText("Rung 0");
});
