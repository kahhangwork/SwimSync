import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import LessonCoachesPage from "./page";

const h = vi.hoisted(() => ({
  level: "edit",
  months: {} as Record<string, unknown>,
  terms: null as unknown,
  held: {} as Record<string, Promise<void>>,
  saving: null as Promise<void> | null,
  assign: (() => {}) as () => void,
  pickerError: null as string | null,
  pickers: null as Promise<void> | null,
  classes: [] as unknown[],
}));

vi.mock("@/lib/lessonDates", async (orig) => ({
  ...(await orig<typeof import("@/lib/lessonDates")>()),
  todayInSg: () => "2026-09-09",
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { operations: h.level } } }),
}));
vi.mock("@/components/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));

const cls = (id: string, title: string, day_of_week: string) => ({
  id, title, day_of_week, start_time: "09:00:00", coach_id: "lead", is_active: true, coaches: { id: "lead", profiles: { full_name: "Lead" } },
});
const lesson = (id: string, class_id: string, title: string, session_date: string) => ({
  id, class_id, session_date, cancelled_at: null,
  classes: { title, colour: null, day_of_week: "monday" }, session_coaches: { coach_id: "sub" },
});

vi.mock("./dao/substitutes.repo", () => ({
  loadPickerData: async () => (await h.pickers, {
    classRows: h.pickerError ? [] : h.classes,
    coachRows: h.pickerError ? [] : [{ id: "lead", profiles: { full_name: "Lead" } }, { id: "sub", profiles: { full_name: "Sam" } }],
    error: h.pickerError,
  }),
  loadCoveredSessions: async (start: string) => {
    const reply = h.months[start.slice(0, 7)] ?? { data: [], error: null };
    await h.held[start.slice(0, 7)];
    return reply;
  },
  loadCoachTerms: async () => h.terms,
  loadMonthSessions: async () => ({ data: [{ id: "s2", session_date: "2026-08-10" }], error: null }),
  loadSessionCoaches: async () => ({ data: [{ id: "r2", lesson_session_id: "s2", coach_id: "sub" }], error: null }),
  assignSessionCoach: async () => {
    await h.saving;
    h.assign();
    return null;
  },
  removeSessionCoach: async () => null,
}));

beforeEach(() => {
  h.level = "edit";
  h.months = {
    "2026-09": { data: [lesson("s1", "c1", "Lane", "2026-09-07")], error: null },
    "2026-08": { data: [lesson("s2", "c2", "Squad", "2026-08-10")], error: null },
  };
  h.terms = { data: ["c1", "c2"].map(class_id => ({ class_id, effective_from: "2026-01-01", paid_coach_id: "lead" })), error: null };
  h.held = {};
  h.saving = null;
  h.assign = () => {};
  h.pickerError = null;
  h.pickers = null;
  h.classes = [cls("c1", "Lane", "monday"), cls("c2", "Squad", "monday")];
});

const classSelect = () => screen.getByLabelText("Class") as HTMLSelectElement;
const setMonth = (value: string) => fireEvent.change(screen.getByLabelText("Month"), { target: { value } });
const setClass = (value: string) => fireEvent.change(classSelect(), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const covered = (name: RegExp) => screen.findByRole("row", { name });

function gate() {
  let open = () => {};
  const promise = new Promise<void>(resolve => { open = resolve; });
  return { promise, open };
}

it("opens on this month's covered lessons across every class", async () => {
  render(<LessonCoachesPage />);
  expect(await covered(/Lane.*7 Sept?.*Lead.*Sam/)).toBeTruthy();
  expect(classSelect().value).toBe("");
  expect(classSelect().options[0].textContent).toBe("All classes: covered lessons");
  expect(screen.getByLabelText("Month")).toHaveProperty("value", "2026-09");
});

it("Assign a substitute opens the first class in the same month", async () => {
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  press("Assign a substitute");
  expect(classSelect().value).toBe("c1");
  expect(await screen.findAllByText("class coach")).not.toHaveLength(0);
  expect(screen.getByLabelText("Month")).toHaveProperty("value", "2026-09");
});

it("Change opens that lesson's class and month with its picker open", async () => {
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  setMonth("2026-08");
  await covered(/Squad/);
  press("Change");
  expect(classSelect().value).toBe("c2");
  expect(screen.getByLabelText("Month")).toHaveProperty("value", "2026-08");
  const row = (await screen.findByText("The class's regular coach is not paid for this lesson.")).closest("tr")!;
  expect(row.textContent).toContain("10 Aug");
  expect(within(row).getByRole("button", { name: "Save" })).toBeTruthy();
});

it("a view-only role sees the covered lessons and the class view, with nothing to press", async () => {
  h.level = "view";
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  expect(screen.queryByRole("button", { name: /Assign a substitute|Change/ })).toBeNull();
  setClass("c2");
  expect(await screen.findAllByText("class coach")).not.toHaveLength(0);
  expect(screen.queryByRole("button", { name: /Assign a substitute|Change/ })).toBeNull();
});

it("never shows a slow month's lessons under a newer month", async () => {
  const slow = gate();
  h.held["2026-08"] = slow.promise;
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  setMonth("2026-08");
  expect(screen.queryByRole("row", { name: /Lane/ })).toBeNull();
  expect(screen.getByText("Loading…")).toBeTruthy();
  setMonth("2026-09");
  await covered(/Lane/);
  await act(async () => slow.open());
  expect(screen.getByRole("row", { name: /Lane/ })).toBeTruthy();
  expect(screen.queryByRole("row", { name: /Squad/ })).toBeNull();
});

it.each(["lessons", "terms"])("shows an error when the %s can't be read, never an empty month", async part => {
  const failed = { data: null, error: "down" };
  if (part === "terms") h.terms = failed;
  else h.months["2026-09"] = failed;
  render(<LessonCoachesPage />);
  expect(await screen.findByText("Could not load the roster. down")).toBeTruthy();
  expect(screen.getByText("Could not load the lessons — see the error above.")).toBeTruthy();
  expect(screen.queryByText("No covered lessons in this month.")).toBeNull();
});

it("shows the picker's error, never lessons with coaches it can't name", async () => {
  h.pickerError = "down";
  render(<LessonCoachesPage />);
  expect(await screen.findByText("Could not load the classes and coaches. down")).toBeTruthy();
  expect(screen.queryByText("Unknown coach")).toBeNull();
  expect(screen.getByText("Could not load the lessons — see the error above.")).toBeTruthy();
});

it("keeps loading until it can name the coaches", async () => {
  const pickers = gate();
  h.pickers = pickers.promise;
  render(<LessonCoachesPage />);
  await act(async () => {});
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(screen.queryByText("Unknown coach")).toBeNull();
  await act(async () => pickers.open());
  expect(await covered(/Lane.*Lead.*Sam/)).toBeTruthy();
});

it("an empty month offers one Assign a substitute button, and a cleared month asks for one", async () => {
  h.months = {};
  render(<LessonCoachesPage />);
  expect(await screen.findByText("No covered lessons in this month.")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Assign a substitute" })).toHaveLength(1);
  setMonth("");
  expect(screen.getByText("Choose a month to see its covered lessons.")).toBeTruthy();
  expect(screen.queryByText("No covered lessons in this month.")).toBeNull();
});

async function saveFrom(month: string) {
  h.assign = () => { h.months["2026-08"] = { data: [], error: null }; };
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  setMonth(month);
  await covered(/Squad/);
  press("Change");
  await screen.findByRole("button", { name: "Save" });
  fireEvent.change(screen.getByDisplayValue("Who taught it?"), { target: { value: "sub" } });
  press("Save");
}

it("going back after a save reads the covered lessons again", async () => {
  await saveFrom("2026-08");
  await screen.findByText(/Sam is still teaching/);
  setClass("");
  expect(screen.queryByRole("row", { name: /Squad/ })).toBeNull();
  expect(await screen.findByText("No covered lessons in this month.")).toBeTruthy();
});

it("a save that finishes after going back refreshes the covered lessons", async () => {
  const save = gate();
  h.saving = save.promise;
  await saveFrom("2026-08");
  setClass("");
  await covered(/Squad/);
  await act(async () => save.open());
  await waitFor(() => expect(screen.getByText("No covered lessons in this month.")).toBeTruthy());
});

it("Change is off for a class that can't be told apart from another", async () => {
  h.classes = [cls("c1", "Lane", "monday"), cls("c9", "Lane", "monday"), cls("c2", "Squad", "monday")];
  h.months["2026-09"] = { data: [lesson("s1", "c1", "Lane", "2026-09-07"), lesson("s3", "c2", "Squad", "2026-09-14")], error: null };
  render(<LessonCoachesPage />);
  const change = (row: HTMLElement) => within(row).getByRole("button", { name: "Change" });
  expect(change(await covered(/Lane/))).toHaveProperty("disabled", true);
  expect(change(await covered(/Squad/))).toHaveProperty("disabled", false);
});

it("Change opens a class made after the page was opened", async () => {
  h.classes = [cls("c1", "Lane", "monday")];
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  h.classes = [cls("c1", "Lane", "monday"), cls("c2", "Squad", "monday")];
  setMonth("2026-08");
  const row = await covered(/Squad/);
  await waitFor(() => expect(within(row).getByRole("button", { name: "Change" })).toHaveProperty("disabled", false));
  press("Change");
  expect(classSelect().value).toBe("c2");
  expect(await screen.findByRole("button", { name: "Save" })).toBeTruthy();
});

it("keeps the classes it has when reading them again fails", async () => {
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  h.pickerError = "down";
  setMonth("2026-08");
  expect(await screen.findByText("Could not load the classes and coaches. down")).toBeTruthy();
  h.pickerError = null;
  setMonth("2026-09");
  await covered(/Lane.*Lead.*Sam/);
  expect(screen.queryByText("Could not load the classes and coaches. down")).toBeNull();
  expect([...classSelect().options].map(o => o.value)).toEqual(["", "c1", "c2"]);
});

it("tells classes with one title apart by day and time, as the class picker does", async () => {
  h.classes = [cls("c1", "Lane", "monday"), { ...cls("c2", "Lane", "monday"), start_time: "11:00:00" }];
  h.months["2026-09"] = { data: [lesson("s1", "c1", "Lane", "2026-09-07"), lesson("s2", "c2", "Lane", "2026-09-07")], error: null };
  render(<LessonCoachesPage />);
  const rows = await screen.findAllByRole("row", { name: /Lane/ });
  const labels = [...classSelect().options].slice(1).map(o => o.textContent!);
  expect(new Set(labels).size).toBe(2);
  for (const label of labels) expect(rows.filter(r => r.textContent!.startsWith(label))).toHaveLength(1);
});

it("keeps loading a new month until the coaches are read again", async () => {
  render(<LessonCoachesPage />);
  await covered(/Lane/);
  const pickers = gate();
  h.pickers = pickers.promise;
  setMonth("2026-08");
  await act(async () => {});
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(screen.queryByRole("row", { name: /Squad/ })).toBeNull();
  await act(async () => pickers.open());
  expect(await covered(/Squad.*Lead.*Sam/)).toBeTruthy();
});
