import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { colourFor } from "@/lib/classColours";
import { useClassList } from "../domain/useClassList";
import { ClassTable } from "./ClassTable";
import { ClassToolbar } from "./ClassToolbar";

let read: Mock;
vi.mock("../dao/classes.repo", () => ({
  fetchClassPage: (...args: unknown[]) => read(...args),
  fetchClassChoices: async () => ({ ...page, rows: [], total: 0 }),
}));

const row = {
  id: "a", title: "Zulu", coach_id: "coach", coach_name: "—", day_of_week: "monday",
  start_time: "10:00:00", end_time: "11:00:00", location_id: "north", location_name: "North",
  price_per_lesson: 35, category_id: null, category_default_capacity: 8, capacity: null,
  colour: null, student_count: 2, trial_count: 1, is_active: true, deactivated_at: null,
};
const page = { total: 2, scopeTotal: 2, revision: "a".repeat(64), offset: 0,
  rows: [row, { ...row, id: "b", title: "Alpha", start_time: "09:00:00", trial_count: 0 }],
  summary: { active: 2, retired: 3 } };
beforeEach(() => {
  read = vi.fn().mockResolvedValue(page);
});

function Classes({ seesPrice = true }: { seesPrice?: boolean }) {
  const model = useClassList();
  return <>
    <ClassToolbar model={model} seesPrice={seesPrice} retireError={null} retireFor={null} />
    <ClassTable model={model} seesPrice={seesPrice} restoringId={null} onSeeStudents={vi.fn()} onEdit={vi.fn()}
      onExtra={vi.fn()} onCancel={vi.fn()} onRetire={vi.fn()} onRestore={vi.fn()} />
  </>;
}

it("preserves server order and shows upcoming trials separately from enrolments", async () => {
  render(<Classes />);
  await screen.findByText("Zulu");
  const first = within(screen.getAllByRole("row")[1]);
  expect(first.getByText("Zulu")).toBeTruthy();
  expect(first.getByTitle("2 enrolled + 1 trial booked").textContent).toBe("2+1");
  expect(within(screen.getAllByRole("row")[2]).getByRole("button", { name: "2" })).toBeTruthy();
});

it.each([["Students", "student_count"], ["Rate", "price_per_lesson"]])(
  "requests descending %s first", async (name, key) => {
    render(<Classes />);
    await screen.findByText("Zulu");
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(read.mock.lastCall?.[0].sort).toEqual({ key, dir: "desc" }));
  });

it("shows the class price only to a role with Pricing access", async () => {
  const { unmount } = render(<Classes />);
  await screen.findByText("Zulu");
  expect(screen.getAllByText("S$35.00")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
  expect(screen.getAllByText("Rate")).toHaveLength(2);
  unmount();
  read.mockResolvedValue({ ...page, rows: page.rows.map(r => ({ ...r, price_per_lesson: null })) });
  render(<Classes seesPrice={false} />);
  await screen.findByText("Zulu");
  fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
  expect(screen.queryByText("Rate")).toBeNull();
  expect(screen.queryByText(/S\$/)).toBeNull();
  expect(screen.getAllByRole("row")[1].children).toHaveLength(screen.getAllByRole("columnheader").length);
});

it("offers retry without showing an empty table on failure", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  render(<Classes />);
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryByText("No classes found.")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("Zulu");
});

it("returns to the first page when searching from the last page", async () => {
  const rows = Array.from({ length: 51 }, (_, index) => ({ ...row, id: String(index), title: "Lesson " + index }));
  read.mockImplementation(async ({ offset, limit, search }) => {
    const matched = rows.filter(item => item.title.includes(search));
    return { ...page, scopeTotal: 51, total: matched.length, offset,
      rows: matched.slice(offset, offset + limit), summary: { active: 51, retired: 0 } };
  });
  render(<Classes />);
  await screen.findByText("1–50 of 51");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByText("Lesson 50");
  expect(screen.queryByText("Lesson 0")).toBeNull();
  fireEvent.change(screen.getByLabelText("Search by class name or coach"), { target: { value: "Lesson 0" } });
  await screen.findByText("Lesson 0");
  expect(read.mock.lastCall?.[0]).toMatchObject({ offset: 0, search: "Lesson 0" });
});

it.each([
  ["its own limit", { capacity: 4 }, "2+1of 4", "50%"],
  ["the class type's limit", {}, "2+1of 8", "25%"],
  ["more children than places", { capacity: 1, trial_count: 0 }, "2of 1", "100%"],
  ["no limit", { category_default_capacity: null }, "2+1", undefined],
])("shows places taken against %s and keeps the text", async (_name, patch, text, width) => {
  read.mockResolvedValue({ ...page, total: 1, rows: [{ ...row, ...patch }] });
  render(<Classes />);
  await screen.findByText("Zulu");
  const cell = screen.getByTitle(/^2 enrolled/).closest("td")!;
  expect(cell.textContent).toBe(text);
  expect(cell.querySelector<HTMLElement>("[aria-hidden] > span")?.style.width).toBe(width);
});

it("marks the class with its colour and leaves the title alone", async () => {
  read.mockResolvedValue({ ...page, total: 1, rows: [{ ...row, colour: "rose" }] });
  render(<Classes />);
  const cell = (await screen.findByText("Zulu")).closest("td")!;
  expect(cell.textContent).toBe("Zulu");
  expect(cell.querySelector("[aria-hidden]")!.className).toContain(colourFor("rose").dot);
});
