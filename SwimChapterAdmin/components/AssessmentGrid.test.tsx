import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { AssessmentGrid } from "./AssessmentGrid";
import type { GradeLevel, GradeWrites, Level, RosterStudent, StrokeCell } from "@/lib/assessment";


const T = "tenant-1";
const LEARNING: GradeLevel = { id: "g1", rank: 1, label: "Learning" };
const MASTERED: GradeLevel = { id: "g2", rank: 2, label: "Mastered" };
const SCALE = [LEARNING, MASTERED];

const LEVELS: Level[] = [
  {
    id: "L1",
    label: "Seahorse",
    sort_order: 1,
    skills: [
      { id: "k1", label: "Kick", sort_order: 1 },
      { id: "k2", label: "Float", sort_order: 2 },
    ],
  },
  { id: "L2", label: "Dolphin", sort_order: 2, skills: [] },
];

const SINCE = "2000-01-01";
const NOW = "2026-09-18T02:00:00.000Z";

function child(progress: RosterStudent["progress"] = []): RosterStudent[] {
  return [{ id: "s1", full_name: "Maya", level_id: "L1", progress }];
}

function fakeWrites(fail = false) {
  const res = () => Promise.resolve({ error: fail ? { message: "boom" } : null });
  return {
    upsertGrades: vi.fn((_cells: StrokeCell[]) => res()),
    clearGrade: vi.fn((_studentId: string, _skillId: string) => res()),
    promoteStudent: vi.fn((_studentId: string, _levelId: string, _currentLevel: string) => res()),
  } satisfies GradeWrites;
}

function mount(roster: RosterStudent[], writes: GradeWrites, onReload = vi.fn(), since = SINCE) {
  const view = render(
    <AssessmentGrid
      tenantId={T}
      roster={roster}
      levels={LEVELS}
      scale={SCALE}
      since={since}
      onReload={onReload}
      writes={writes}
    />
  );
  const cells = Array.from(view.container.querySelectorAll("tbody td button")).slice(0, 2);
  return { ...view, cells, onReload };
}

const flush = () => act(async () => {});

afterEach(() => {
  vi.useRealTimers();
});

describe("AssessmentGrid — injected writes", () => {
  it("(a) a cycle click on an ungraded cell upserts ONE cell, carrying tenant_id", async () => {
    const w = fakeWrites();
    const { cells } = mount(child(), w);

    fireEvent.click(cells[0]);
    await flush();

    expect(w.upsertGrades).toHaveBeenCalledTimes(1);
    expect(w.upsertGrades).toHaveBeenCalledWith([
      { student_id: "s1", skill_id: "k1", tenant_id: T, grade_level_id: "g1" },
    ]);
    expect(w.clearGrade).not.toHaveBeenCalled();
  });

  it("(b) cycling past the top grade CLEARS — a delete, never an upsert", async () => {
    const w = fakeWrites();
    const { cells } = mount(
      child([{ skill_id: "k1", grade_level_id: "g2", graded_at: NOW }]),
      w
    );

    fireEvent.click(cells[0]);
    await flush();

    expect(w.clearGrade).toHaveBeenCalledTimes(1);
    expect(w.clearGrade).toHaveBeenCalledWith("s1", "k1");
    expect(w.upsertGrades).not.toHaveBeenCalled();
  });

  it("(c) a paint stroke is ONE upsert, deduped (a re-crossed cell appears once)", async () => {
    vi.useFakeTimers();
    const w = fakeWrites();
    const { cells } = mount(child(), w);

    fireEvent.click(screen.getByRole("button", { name: "Learning" }));
    fireEvent.click(cells[0]);
    fireEvent.click(cells[1]);
    fireEvent.click(cells[0]);
    expect(w.upsertGrades).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(350);
    });

    expect(w.upsertGrades).toHaveBeenCalledTimes(1);
    const sent = w.upsertGrades.mock.calls[0][0];
    expect(sent).toHaveLength(2);
    expect(sent.map((c) => c.skill_id).sort()).toEqual(["k1", "k2"]);
    expect(sent.every((c) => c.grade_level_id === "g1" && c.tenant_id === T)).toBe(true);
  });

  it("(d) a failed stroke restores EVERY painted cell and re-reads once", async () => {
    vi.useFakeTimers();
    const w = fakeWrites(true);
    const { cells, onReload } = mount(child(), w);

    fireEvent.click(screen.getByRole("button", { name: "Learning" }));
    fireEvent.click(cells[0]);
    fireEvent.click(cells[1]);
    expect(cells[0].textContent).toContain("Learning");

    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    await flush();

    expect(onReload).toHaveBeenCalledTimes(1);
    expect(cells[0].textContent).toBe("—");
    expect(cells[1].textContent).toBe("—");
    expect(screen.getByText(/none of them were/)).toBeTruthy();
  });

  it("(e) Move up promotes through promoteStudent(studentId, nextLevelId, currentLevel)", async () => {
    const w = fakeWrites();
    const onReload = vi.fn();
    mount(
      child([
        { skill_id: "k1", grade_level_id: "g2", graded_at: NOW },
        { skill_id: "k2", grade_level_id: "g2", graded_at: NOW },
      ]),
      w,
      onReload
    );

    fireEvent.click(screen.getByRole("button", { name: /Move up to Dolphin/ }));
    await flush();

    expect(w.promoteStudent).toHaveBeenCalledTimes(1);
    expect(w.promoteStudent).toHaveBeenCalledWith("s1", "L2", "L1");
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Maya moved up to Dolphin.")).toBeTruthy();
  });
});

describe("AssessmentGrid — a re-confirmed grade reads fresh at once", () => {
  it("re-painting last round's Mastered offers Move up without a reload", async () => {
    vi.useFakeTimers();
    const w = fakeWrites();
    const OLD = "2026-06-01T02:00:00.000Z";
    mount(
      child([
        { skill_id: "k1", grade_level_id: "g2", graded_at: OLD },
        { skill_id: "k2", grade_level_id: "g2", graded_at: OLD },
      ]),
      w,
      vi.fn(),
      "2026-09-01"
    );
    expect(screen.queryByRole("button", { name: /Move up to Dolphin/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Mastered" }));
    const cells = Array.from(document.querySelectorAll("tbody td button")).slice(0, 2);
    fireEvent.click(cells[0]);
    fireEvent.click(cells[1]);
    await act(async () => {
      vi.advanceTimersByTime(350);
    });

    expect(w.upsertGrades).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Move up to Dolphin/ })).toBeTruthy();
  });
});

describe("AssessmentGrid — a grade's date is Singapore's calendar day", () => {
  it("a grade stamped 18:00Z on 17 Sep reads as graded 18 Sep (SGT), in the title and the stale label", () => {
    mount(
      child([{ skill_id: "k1", grade_level_id: "g1", graded_at: "2026-09-17T18:00:00.000Z" }]),
      fakeWrites(),
      vi.fn(),
      "2026-10-01"
    );
    const cell = Array.from(document.querySelectorAll("tbody td button"))[0] as HTMLElement;
    expect(cell.getAttribute("title")).toMatch(/^Last graded 18 Sept? 2026$/);
    expect(cell.textContent).toMatch(/18 Sep/);
    expect(cell.textContent).not.toMatch(/17 Sep/);
  });
});

describe("AssessmentGrid — the grid scrolls inside its own container", () => {
  it("every level's table sits directly in an overflow-x-auto wrapper", () => {
    const { container } = mount(child(), fakeWrites());
    const tables = Array.from(container.querySelectorAll("table"));
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table.parentElement?.classList.contains("overflow-x-auto")).toBe(true);
    }
  });
});

describe("AssessmentGrid — leaving before the paint stroke is sent", () => {
  function paintAndLeave(fail: boolean) {
    vi.useFakeTimers();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const w = fakeWrites(fail);
    const { cells, unmount, onReload } = mount(child(), w);
    fireEvent.click(screen.getByRole("button", { name: "Learning" }));
    fireEvent.click(cells[0]);
    fireEvent.click(cells[1]);
    unmount();
    return { w, alert, onReload };
  }

  it("saves the painted cells once, not zero times and not twice", async () => {
    const { w, alert } = paintAndLeave(false);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(w.upsertGrades).toHaveBeenCalledTimes(1);
    expect(w.upsertGrades.mock.calls[0][0].map((c) => c.skill_id)).toEqual(["k1", "k2"]);
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("says so when that save fails, without reloading a closed grid", async () => {
    const { alert, onReload } = paintAndLeave(true);
    await flush();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("writes nothing when nothing is waiting", async () => {
    const w = fakeWrites();
    mount(child(), w).unmount();
    await flush();
    expect(w.upsertGrades).not.toHaveBeenCalled();
  });
});

describe("assessment table controls", () => {
  const roster = Array.from({ length: 51 }, (_, i) => ({
    id: "s" + i, full_name: "Child " + String(i).padStart(2, "0"), level_id: "L1",
    progress: i === 50 ? [{ skill_id: "k1", grade_level_id: "g1", graded_at: NOW }] : [],
  }));

  it("finds grades beyond the first page and keeps edits on the selected student", async () => {
    const writes = fakeWrites();
    const { container } = mount(roster, writes);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(50);
    fireEvent.click(screen.getByText("Next"));
    expect(screen.getByText("Child 50")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search Seahorse"), { target: { value: "learning" } });
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    fireEvent.click(container.querySelector("tbody button")!);
    await flush();
    expect(writes.upsertGrades).toHaveBeenCalledWith([expect.objectContaining({ student_id: "s50", skill_id: "k1", grade_level_id: "g2" })]);
    expect(container.querySelector("tbody button")?.textContent).toBe("Mastered");
    fireEvent.click(screen.getByText("Clear all"));
    expect(screen.getByText("Child 00")).toBeTruthy();
  });

  it("orders by grade with blank last and filters by the selected skill", async () => {
    const { container } = mount(roster, fakeWrites());
    fireEvent.click(screen.getByTitle("Sort by Kick"));
    expect(container.querySelector("tbody td")?.textContent).toBe("Child 50");
    fireEvent.click(screen.getByText("Filters"));
    fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "k1" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Learning" }));
    fireEvent.click(screen.getByText("Apply"));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByText("Child 50")).toBeTruthy();
  });
});


it("keeps promotion and cycling locked until a queued stroke settles, including after paging", async () => {
  vi.useFakeTimers();
  const w = fakeWrites();
  const { container } = mount(Array.from({ length: 51 }, (_, i) => ({
    ...child()[0], id: String(i), full_name: "Child " + String(i).padStart(2, "0"),
  })), w);
  fireEvent.click(screen.getByText("Mastered"));
  fireEvent.click(screen.getAllByText("All Mastered")[0]);
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Previous"));
  fireEvent.click(screen.getByText(/Done painting/));
  fireEvent.click(screen.getByText(/Move up to/));
  fireEvent.click(container.querySelector("tbody button")!);
  expect(w.promoteStudent).not.toHaveBeenCalled();
  expect(w.clearGrade).not.toHaveBeenCalled();
  await act(async () => { vi.advanceTimersByTime(350); });
  expect(w.upsertGrades.mock.calls[0][0].map(cell => cell.student_id)).toEqual(["0", "0"]);
  fireEvent.click(screen.getByText(/Move up to/));
  await flush();
  expect(w.promoteStudent).toHaveBeenCalledWith("0", "L2", "L1");
});

it("spans the guidance column for an empty unlevelled group", () => {
  const { container } = mount([{ ...child()[0], level_id: null }], fakeWrites());
  fireEvent.change(screen.getByLabelText("Search No level set"), { target: { value: "missing" } });
  expect(container.querySelector("td")?.colSpan).toBe(container.querySelectorAll("th").length);
});
