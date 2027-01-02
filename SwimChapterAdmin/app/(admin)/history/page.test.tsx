import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import HistoryPage from "./page";

let read: Mock;
let choices: Mock;
let nameRead: Mock;
vi.mock("./dao/history.repo", () => ({
  fetchHistoryPage: (...args: unknown[]) => read(...args),
  fetchHistoryChoices: (...args: unknown[]) => choices(...args),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { from: (table: string) => ({ select: () => ({ in: (_: string, ids: string[]) => nameRead(table, ids) }) }) },
}));

const actor = "16950000-0000-0000-0000-000000000011";
const rows = Array.from({ length: 51 }, (_, i) => ({
  id: String(i), created_at: "2026-09-15T00:30:00+08:00", actor_id: i === 0 ? actor : null,
  actor_name: null, action: "edit", entity_type: "Class", entity_id: "class",
  old_value: { title: "Old" }, new_value: { title: "Revision " + i },
}));
const page = { offset: 0, total: 51, scopeTotal: 51, revision: "a".repeat(64) };
const initial = { entityFilter: "All", dateFrom: "", dateTo: "" };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  nameRead = vi.fn().mockResolvedValue({ data: [], error: null });
  read = vi.fn().mockImplementation(async ({ offset }) => ({
    ...page, offset, rows: rows.slice(offset, offset + 50),
  }));
  choices = vi.fn().mockImplementation(async (_, column) => {
    const options = column === "actor"
      ? [{ value: actor, label: "unknown user (16950000…)" }, { value: null, label: "system" }]
      : column === "what"
        ? [{ value: "Changed lesson_session", label: "Changed lesson_session" }]
        : [{ value: "title", label: "title" }];
    return { ...page, rows: options, total: options.length };
  });
});

it("pages newest first, distinguishes hidden actors and resets the offset on literal search", async () => {
  render(<HistoryPage />);
  await screen.findByText("Revision 0");
  expect(read.mock.lastCall).toEqual([expect.objectContaining({
    offset: 0, limit: 50, sort: { key: "created_at", dir: "desc" },
  }), initial]);
  const visible = screen.getAllByRole("row");
  expect(within(visible[1]).getByText("unknown user (16950000…)")).toBeTruthy();
  expect(within(visible[2]).getByText("system")).toBeTruthy();
  expect(screen.queryByText("Revision 50")).toBeNull();
  click("Next");
  await screen.findByText("Revision 50");
  expect(screen.queryByText("Revision 0")).toBeNull();
  expect(read.mock.lastCall?.[0].offset).toBe(50);
  change("Search history", "%_,");
  await waitFor(() => expect(read.mock.lastCall?.[0]).toMatchObject({ offset: 0, search: "%_," }));
});

it("combines Type and SGT dates with actor and field filters and resets all criteria", async () => {
  render(<HistoryPage />);
  await screen.findByText("Revision 0");
  change("Type", "Class");
  change("From", "2026-09-14");
  change("To", "2026-09-15");
  const scope = { entityFilter: "Class", dateFrom: "2026-09-14", dateTo: "2026-09-15" };
  await waitFor(() => expect(read.mock.lastCall?.[1]).toEqual(scope));
  await screen.findByText("Revision 0");
  click("Filters");
  for (const [name, key] of [["When", "created_at"], ["Who", "actor"], ["What", "what"], ["Change", "change"]]) {
    expect(screen.getByRole("option", { name })).toHaveProperty("value", key);
  }
  change("Filter column", "actor");
  fireEvent.click(await screen.findByRole("checkbox", { name: /unknown user/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: "system" }));
  expect(choices.mock.lastCall).toEqual([expect.anything(), "actor", scope]);
  click("Apply");
  await screen.findByText("Revision 0");
  click("Filters");
  change("Filter column", "change");
  fireEvent.click(await screen.findByRole("checkbox", { name: "title" }));
  expect(choices.mock.lastCall).toEqual([expect.objectContaining({ filters: { actor: [actor, null] } }), "change", scope]);
  click("Apply");
  change("Search history", "Revision");
  await waitFor(() => expect(read.mock.lastCall).toEqual([
    expect.objectContaining({ search: "Revision", filters: { actor: [actor, null], change: ["title"] } }), scope,
  ]));
  click("Clear all");
  await waitFor(() => expect(read.mock.lastCall).toEqual([
    expect.objectContaining({ offset: 0, search: "", filters: {} }), initial,
  ]));
  expect(screen.getByLabelText("Type")).toHaveProperty("value", "All");
  for (const label of ["From", "To", "Search history"]) expect(screen.getByLabelText(label)).toHaveProperty("value", "");
});

it("names lessons and families in plain words, and still asks for the stored types", async () => {
  read.mockResolvedValue({ ...page, total: 1, scopeTotal: 1, rows: [{ ...rows[0], entity_type: "lesson_session" }] });
  render(<HistoryPage />);
  await screen.findByText("Revision 0");
  expect(screen.getAllByRole("cell")[2].textContent).toBe("Changed Lesson");
  expect(within(screen.getByLabelText("Type")).getAllByRole("option").map(o => o.textContent))
    .toEqual(["All types", "Student", "Class", "Profile", "Business", "Family", "Lesson", "Coach"]);
  change("Type", "ParentTenant");
  await waitFor(() => expect(read.mock.lastCall?.[1].entityFilter).toBe("ParentTenant"));
  await screen.findByText("Revision 0");
  click("Filters");
  change("Filter column", "what");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Changed Lesson" }));
  click("Apply");
  await waitFor(() => expect(read.mock.lastCall?.[0].filters).toEqual({ what: ["Changed lesson_session"] }));
});

it("hides stale results during a failed sort and retries the same criteria", async () => {
  render(<HistoryPage />);
  await screen.findByText("Revision 0");
  let fail!: (e: Error) => void;
  read.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  click("Who");
  expect(screen.queryByText("Revision 0")).toBeNull();
  const failed = read.mock.lastCall;
  expect(failed?.[0].sort.key).toBe("actor");
  fail(new Error("offline"));
  await screen.findByRole("alert");
  expect(screen.queryByText("Revision 0")).toBeNull();
  expect(screen.queryByText("No changes recorded.")).toBeNull();
  click("Retry");
  await screen.findByText("Revision 0");
  expect(read.mock.lastCall).toEqual(failed);
});

it("explains an invalid date range and recovers when it is corrected", async () => {
  render(<HistoryPage />);
  await screen.findByText("Revision 0");
  change("From", "2026-11-30");
  change("To", "2026-11-29");
  expect((await screen.findByRole("alert")).textContent).toMatch(/date range/);
  expect(screen.queryByText("Retry")).toBeNull();
  expect(screen.queryByText("Revision 0")).toBeNull();
  change("To", "2026-11-30");
  await screen.findByText("Revision 0");
  expect(screen.queryByRole("alert")).toBeNull();
});

const student = "16950000-0000-0000-0000-000000000021";
const level = "16950000-0000-0000-0000-000000000022";
const moved = {
  ...rows[0], entity_type: "Student", entity_id: student, old_value: { level_id: null }, new_value: { level_id: level },
};
const onePage = { ...page, total: 1, scopeTotal: 1, rows: [moved] };

it("names the people and levels on the page", async () => {
  read.mockResolvedValue(onePage);
  nameRead.mockImplementation(async (table: string) => ({
    data: [table === "students" ? { id: student, name: "Emma Ong" } : { id: level, name: "Dolphin" }], error: null,
  }));
  render(<HistoryPage />);
  await screen.findByText("Dolphin");
  expect(screen.getAllByRole("cell")[3].textContent).toBe("Emma Ong · level_id: — → Dolphin");
  expect(nameRead.mock.calls).toEqual([["students", [student]], ["tenant_levels", [level]]]);
});

it("a failed name read shows ids and leaves the page working", async () => {
  read.mockResolvedValue(onePage);
  nameRead.mockImplementation(async (table: string) => {
    if (table === "students") throw new Error("offline");
    return { data: null, error: { message: "permission denied" } };
  });
  render(<HistoryPage />);
  await screen.findByText(level);
  expect(screen.getAllByRole("cell")[3].textContent).toBe(`level_id: — → ${level}`);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("drops names that arrive after the search has moved on", async () => {
  read.mockResolvedValueOnce(onePage);
  let late!: (reply: unknown) => void;
  nameRead.mockReturnValue(new Promise((resolve) => { late = resolve; }));
  render(<HistoryPage />);
  await waitFor(() => expect(nameRead).toHaveBeenCalledTimes(2));
  change("Type", "Class");
  await screen.findByText("Revision 0");
  late({ data: [{ id: level, name: "Dolphin" }], error: null });
  await new Promise((resolve) => setTimeout(resolve));
  expect(screen.getByText("Revision 0")).toBeTruthy();
  expect(screen.queryByText("Dolphin")).toBeNull();
});

it("says nothing is recorded only when nothing is searched or filtered", async () => {
  read.mockResolvedValue({ ...page, total: 0, scopeTotal: 0, rows: [] });
  render(<HistoryPage />);
  await screen.findByText("No changes recorded.");
  expect(screen.queryByRole("table")).toBeNull();
  change("Type", "Class");
  await screen.findByText("No changes match these filters.");
  expect(screen.queryByText("No changes recorded.")).toBeNull();
});
