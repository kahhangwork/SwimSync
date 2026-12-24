import { describe, it, expect, vi } from "vitest";
import { renderHook, act, render, screen, fireEvent, cleanup } from "@testing-library/react";


const { rpc, repo } = vi.hoisted(() => ({
  rpc: { renameStudent: vi.fn(), removeFromClass: vi.fn() },
  repo: { fetchLevels: vi.fn(), updateStudentLevel: vi.fn() },
}));
vi.mock("../dao/classes.rpc", () => rpc);
vi.mock("../dao/classes.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useRenameChild } from "../domain/useRenameChild";
import { useRosterLevel } from "../domain/useRosterLevel";
import { RosterDrawer } from "./RosterDrawer";

const noop = () => {};
const cls = {
  id: "c1", title: "Sun 9am", day_of_week: "sunday", start_time: "09:00",
  end_time: "09:45", location_name: "Pool", coach_id: "k1",
} as never;

function drawer(over: Partial<Parameters<typeof RosterDrawer>[0]> = {}) {
  const props = {
    drawerClass: cls, onClose: noop, rosterError: null, shadows: [], shadowError: null,
    shadowBusy: false, shadowPick: "", onShadowPick: noop, shadowFrom: "", onShadowFrom: noop,
    onAssignShadow: noop, onEndShadow: noop, coaches: [], covMap: new Map(),
    openRoster: {
      enrolled: [{ student_id: "s1", full_name: "Kai", level_label: "Otter", level_id: "L1",
                   enrolled_at: "2026-07-08T04:00:00Z" }],
      trials: [{ student_id: "s2", full_name: "Dev", level_label: null, session_date: "2099-01-01" }],
    },
    onChangeStart: vi.fn(), onRemove: vi.fn(), onRename: vi.fn(), onSetLevel: vi.fn(),
    levels: [{ id: "L1", label: "Otter" }, { id: "L2", label: "Dolphin" }],
    savingLevelFor: null, levelError: null,
    ...over,
  };
  render(<RosterDrawer {...props} />);
  return props;
}

describe("RosterDrawer — enrolled row edits", () => {
  it("one menu, on the enrolled child only, with full-verb items", () => {
    const p = drawer();
    expect(screen.getAllByRole("button", { name: /^More actions/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "More actions for Kai" }));
    expect(screen.getByText("Rename…")).toBeTruthy();
    expect(screen.getByText("Change start date…")).toBeTruthy();
    fireEvent.click(screen.getByText("Remove from this class…"));
    expect(p.onRemove).toHaveBeenCalledWith(expect.objectContaining({ student_id: "s1" }));
  });

  it("the level picker shows the child's level and sends the new one", () => {
    const p = drawer();
    const sel = screen.getByRole("combobox", { name: "Level for Kai" }) as HTMLSelectElement;
    expect(sel.value).toBe("L1");
    fireEvent.change(sel, { target: { value: "L2" } });
    expect(p.onSetLevel).toHaveBeenCalledWith("s1", "Kai", "L2", "L1");
    expect(screen.queryByRole("combobox", { name: "Level for Dev" })).toBeNull();
  });

  it("no ladder → the level is text, not a picker", () => {
    drawer({ levels: [] });
    expect(screen.queryByRole("combobox", { name: /^Level for/ })).toBeNull();
    expect(screen.getAllByText("Otter").length).toBeGreaterThan(0);
  });
});

it("shows initials beside enrolled children and trial guests, with the names unchanged", () => {
  drawer({ covMap: new Map([["s1", { coverage: "package", lessonsRemaining: 3 } as never]]) });
  for (const [name, initials, line] of [["Kai", "K", "KaiPackage · 3 left"], ["Dev", "D", "Dev"]]) {
    const person = screen.getByText(name);
    expect(person.querySelector("[data-initials]")!.getAttribute("data-initials")).toBe(initials);
    expect(person.closest("p")!.textContent).toBe(line);
  }
});

describe("useRenameChild", () => {
  function setup(fullName = "Kai") {
    const onDone = vi.fn();
    const h = renderHook(() => useRenameChild(onDone));
    act(() => h.result.current.open({ studentId: "s1", fullName }));
    return { ...h, onDone };
  }

  it("trims and sends the new name through rename_student", async () => {
    rpc.renameStudent.mockResolvedValueOnce({ error: null });
    const { result, onDone } = setup();
    act(() => result.current.setName("  Kai Tan "));
    await act(() => result.current.save());
    expect(rpc.renameStudent).toHaveBeenLastCalledWith({ p_student_id: "s1", p_new_name: "Kai Tan" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("an unchanged name sends nothing", async () => {
    const before = rpc.renameStudent.mock.calls.length;
    const { result } = setup();
    await act(() => result.current.save());
    expect(rpc.renameStudent.mock.calls.length).toBe(before);
    expect(result.current.target).toBeNull();
  });

  it("the RPC's refusal is shown verbatim and the dialog stays open", async () => {
    rpc.renameStudent.mockResolvedValueOnce({ error: { message: "That name is already registered." } });
    const { result, onDone } = setup();
    act(() => result.current.setName("Ann"));
    await act(() => result.current.save());
    expect(result.current.error).toBe("That name is already registered.");
    expect(result.current.target).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("useRosterLevel", () => {
  it("names a cross-business refusal (23514) instead of inviting a retry", async () => {
    repo.updateStudentLevel.mockResolvedValueOnce({ error: { code: "23514" } });
    const onDone = vi.fn();
    const { result } = renderHook(() => useRosterLevel(onDone));
    await act(() => result.current.setLevel("s1", "Kai", "L9", "L1"));
    expect(result.current.error).toBe("That level belongs to a different business.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a saved level refreshes the roster", async () => {
    repo.updateStudentLevel.mockResolvedValueOnce({ error: null });
    const onDone = vi.fn();
    const { result } = renderHook(() => useRosterLevel(onDone));
    await act(() => result.current.setLevel("s1", "Kai", "L2", "L1"));
    expect(repo.updateStudentLevel).toHaveBeenLastCalledWith("s1", "L2", "L1");
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("RosterDrawer — the shadow-rate warning is a date comparison against the assignment start", () => {
  const coach = (shadowRateFrom: string | null | undefined) => [
    { id: "k1", full_name: "Lead", shadowRateFrom: null },
    { id: "k2", full_name: "Shadow Sam", shadowRateFrom },
  ];

  it("leaves a disabled coach out of the shadow list, but keeps their past shadowing", () => {
    drawer({
      coaches: [{ id: "k2", full_name: "Ben", shadowRateFrom: null }, { id: "k3", full_name: "Cat", shadowRateFrom: null, disabled: true }] as never,
      shadows: [{ id: "sh1", coach_id: "k3", coach_name: "Cat", effective_from: "2026-01-01", effective_to: "2026-02-01" }] as never,
    });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toContain("Ben");
    expect(screen.queryByRole("option", { name: "Cat" })).toBeNull();
    expect(screen.getByText("Cat")).toBeTruthy();
  });

  it("tells two coaches with one name apart in the shadow list", () => {
    const twins = [["k2", "s1@x.test"], ["k3", "s2@x.test"]].map(([id, email]) => ({ id, full_name: "Sam", email, shadowRateFrom: null }));
    drawer({ coaches: twins as never });
    expect(screen.getAllByRole<HTMLOptionElement>("option").filter((o) => /^k/.test(o.value)).map((o) => o.textContent))
      .toEqual(["Sam · s1@x.test", "Sam · s2@x.test"]);
  });

  it("a coach with no shadow rate at all is warned about", () => {
    drawer({ coaches: coach(null) as never, shadowPick: "k2", shadowFrom: "2026-02-01" });
    expect(screen.getByRole("status").textContent).toContain("This coach has no shadow rate yet.");
  });

  it("a rate that could not be read says so, and never that there is none", () => {
    drawer({ coaches: coach(undefined).map((c) => ({ ...c, shadowRateUnread: true })) as never, shadowPick: "k2", shadowFrom: "2026-02-01" });
    const status = screen.getByRole("status").textContent!;
    expect(status).toContain("Could not check this coach's shadow rate. Set one on Coaches before payroll");
    expect(status).not.toContain("no shadow rate yet");
  });

  it("a role that can't see pay is told nothing about the rate", () => {
    drawer({ coaches: coach(undefined) as never, shadowPick: "k2", shadowFrom: "2026-02-01" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a rate dated after the chosen start date warns that it only starts later", () => {
    drawer({ coaches: coach("2021-01-01") as never, shadowPick: "k2", shadowFrom: "2020-01-01" });
    const status = screen.getByRole("status").textContent ?? "";
    expect(status).toContain("only starts on");
    expect(status).toMatch(/\b1 Jan\b/);
    expect(status).toContain("after this assignment does");
  });

  it("a rate in force on the chosen start date shows no warning", () => {
    drawer({ coaches: coach("2020-01-01") as never, shadowPick: "k2", shadowFrom: "2020-01-01" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a picked shadow states how long they are paid, and only once picked", () => {
    const line = /Paid for each lesson that runs until you end it, except any they are marked absent from\./;
    drawer({ coaches: coach("2020-01-01") as never, shadowPick: "" });
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    drawer({ coaches: coach("2020-01-01") as never, shadowPick: "k2", shadowFrom: "2020-01-01" });
    expect(screen.getByText(line)).toBeTruthy();
  });

  it("with no coach picked there is no warning", () => {
    drawer({ coaches: coach(null) as never, shadowPick: "", shadowFrom: "2026-02-01" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

it("holds the roster level lock until the refresh settles", async () => {
  let done!: () => void;
  const refresh = new Promise<void>(resolve => { done = resolve; });
  const { result } = renderHook(() => useRosterLevel(() => refresh));
  repo.updateStudentLevel.mockResolvedValueOnce({ error: null });
  let saving!: Promise<void>;
  await act(async () => { saving = result.current.setLevel("s1", "Child", "next", "old"); });
  expect(result.current.savingFor).toBe("s1");
  await act(async () => { done(); await saving; });
  expect(result.current.savingFor).toBeNull();
});
