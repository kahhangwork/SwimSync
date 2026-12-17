import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    loadShadows: vi.fn(),
  },
  rpc: {
    assignClassShadow: vi.fn(() => Promise.resolve({ data: null, error: null })),
    endClassShadow: vi.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));
vi.mock("../dao/classes.repo", () => repo);
vi.mock("../dao/classes.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useClassDrawer test reached the real supabase client");
});

import { useClassDrawer } from "./useClassDrawer";
import type { ClassRow, Coach } from "../types";

const cls = { id: "c1", title: "Mon Squad" } as unknown as ClassRow;
const ann: Coach = { id: "k1", full_name: "Ann", shadowRateFrom: null } as Coach;
const shadowRow = { id: "sh1", coach_id: "k1", effective_from: "2026-01-01", effective_to: null };
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  vi.clearAllMocks();
  repo.loadShadows.mockImplementation(() => Promise.resolve({ data: [shadowRow], error: null }));
});

describe("useClassDrawer — the shadow list follows the open class", () => {
  it("re-runs loadShadows when the coaches arrive, so names resolve instead of Unknown coach", async () => {
    const { result, rerender } = renderHook(({ coaches }) => useClassDrawer(coaches), {
      initialProps: { coaches: [] as Coach[] },
    });
    act(() => result.current.setDrawerClass(cls));
    await settle();
    expect(repo.loadShadows).toHaveBeenCalledTimes(1);
    expect(result.current.shadows[0].coach_name).toBe("Unknown coach");
    rerender({ coaches: [ann] });
    await settle();
    expect(repo.loadShadows).toHaveBeenCalledTimes(2);
    expect(result.current.shadows[0].coach_name).toBe("Ann");
  });

  it("a list reload handing back a new object for the same class does not refetch", async () => {
    const { result } = renderHook(() => useClassDrawer([ann]));
    act(() => result.current.setDrawerClass(cls));
    await settle();
    act(() => result.current.setDrawerClass({ ...cls } as ClassRow));
    await settle();
    expect(repo.loadShadows).toHaveBeenCalledTimes(1);
  });

  it("closing the drawer clears the shadows, the pick, the date and the error", async () => {
    rpc.assignClassShadow.mockImplementationOnce(() => Promise.resolve({ data: null, error: { message: "already shadowing" } }) as any);
    const { result } = renderHook(() => useClassDrawer([ann]));
    act(() => result.current.setDrawerClass(cls));
    await settle();
    act(() => {
      result.current.setShadowPick("k1");
      result.current.setShadowFrom("2026-02-01");
    });
    await act(() => result.current.handleAssignShadow());
    expect(result.current.shadows).toHaveLength(1);
    expect(result.current.shadowPick).toBe("k1");
    expect(result.current.shadowError).toBe("already shadowing");
    act(() => result.current.setDrawerClass(null));
    await settle();
    expect(result.current.shadows).toEqual([]);
    expect(result.current.shadowPick).toBe("");
    expect(result.current.shadowFrom).toBe("");
    expect(result.current.shadowError).toBeNull();
  });
});

describe("useClassDrawer — a late answer never fills another class's drawer", () => {
  const other = { id: "c2", title: "Tue Squad" } as unknown as ClassRow;
  const list = (id: string) => ({ data: [{ ...shadowRow, id }], error: null });
  const answers: Record<string, (v: unknown) => void> = {};
  beforeEach(() => {
    repo.loadShadows.mockImplementation((id: string) => new Promise((r) => { answers[id] = r; }));
  });

  it("the previous class's shadows are ignored once the next class is open", async () => {
    const { result } = renderHook(() => useClassDrawer([ann]));
    act(() => result.current.setDrawerClass(cls));
    act(() => result.current.setDrawerClass(other));
    await act(async () => answers.c2(list("sh-c2")));
    await act(async () => answers.c1(list("sh-c1")));
    expect(result.current.shadows.map((s) => s.id)).toEqual(["sh-c2"]);
  });

  it("the previous class's shadows do not fill a closed drawer", async () => {
    const { result } = renderHook(() => useClassDrawer([ann]));
    act(() => result.current.setDrawerClass(cls));
    act(() => result.current.setDrawerClass(null));
    await act(async () => answers.c1(list("sh-c1")));
    expect(result.current.shadows).toEqual([]);
  });

  it("a save that finishes after the switch does not reload the previous class", async () => {
    let saved: (v: { data: null; error: null }) => void = () => {};
    rpc.endClassShadow.mockImplementationOnce(() => new Promise((r) => { saved = r; }));
    const { result } = renderHook(() => useClassDrawer([ann]));
    act(() => result.current.setDrawerClass(cls));
    await act(async () => answers.c1(list("sh-c1")));
    let ending: Promise<void> = Promise.resolve();
    act(() => {
      ending = result.current.handleEndShadow("k1");
    });
    act(() => result.current.setDrawerClass(other));
    await act(async () => answers.c2(list("sh-c2")));
    repo.loadShadows.mockClear();
    await act(async () => saved({ data: null, error: null }));
    await act(async () => {
      answers.c2(list("sh-c2"));
      await ending;
    });
    expect(repo.loadShadows).not.toHaveBeenCalledWith("c1");
    expect(result.current.shadows.map((s) => s.id)).toEqual(["sh-c2"]);
    expect(result.current.shadowBusy).toBe(false);
  });
});
