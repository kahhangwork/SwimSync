import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    activatePendingPurchase: vi.fn(),
    insertPurchase: vi.fn(),
    findConvertedReferral: vi.fn(async () => ({ data: null })),
    findReferrerReward: vi.fn(async () => ({ data: null })),
    cancelPurchase: vi.fn(),
  },
  rpc: {
    fetchBacklogPage: vi.fn(),
    drawPreviewedLessons: vi.fn(),
    invokePackageEmail: vi.fn(async () => ({})),
    fetchSuggestedStart: vi.fn(async () => "2026-09-01"),
    fetchPreviewPrice: vi.fn(async () => null),
    myTenantId: vi.fn(async () => "t1"),
  },
}));

vi.mock("../dao/backlogPage.rpc", () => ({ fetchBacklogPage: rpc.fetchBacklogPage }));
vi.mock("../dao/packages.repo", () => repo);
vi.mock("../dao/packages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: backlog test reached the real supabase client");
});

import { useBacklogDraw } from "./useBacklogDraw";
import { usePurchaseActions } from "./usePurchaseActions";
import { useSale } from "./useSale";
import { LESSONS_CHANGED, summariseBacklog, drawResultText, type BacklogPage, type BacklogRow } from "./backlogDraw";
import type { Purchase } from "../types";

const ROW = (over: Partial<BacklogRow> = {}): BacklogRow => ({
  session_date: "2026-09-04",
  student_id: "s1",
  student_name: "Ava",
  class_title: "Dolphins Fri 4pm",
  funding_package_id: "pkg-1",
  funding_package_name: "10 lessons",
  funds_this: true,
  ...over,
});

const FINGERPRINT = "f".repeat(64);
const WHOLE = { after: null, through: null };
const DRAWN = { p_package: "pkg-1", p_after: null, p_through: null, p_fingerprint: FINGERPRINT };
const page = (rows: BacklogRow[]) => ({
  rows, total: rows.length, scopeTotal: rows.length, summary: { ...summariseBacklog(rows), fingerprint: FINGERPRINT },
  revision: "a".repeat(64), offset: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("summariseBacklog / drawResultText", () => {
  it("splits rows into this package / another package / stays ad-hoc", () => {
    expect(
      summariseBacklog([
        ROW(),
        ROW({ student_id: "s2" }),
        ROW({ student_id: "s3", funds_this: false, funding_package_id: "pkg-0" }),
        ROW({ student_id: "s4", funds_this: false, funding_package_id: null, funding_package_name: null }),
      ])
    ).toEqual({ total: 4, thisPackage: 2, otherPackage: 1, adhoc: 1 });
  });

  it("a 0 from the draw says the lessons stay ad-hoc", () => {
    expect(drawResultText(0)).toMatch(/Nothing was drawn.*stay ad-hoc/);
    expect(drawResultText(1)).toBe("Drew 1 lesson from the family's packages.");
    expect(drawResultText(3)).toBe("Drew 3 lessons from the family's packages.");
  });
});

describe("useBacklogDraw", () => {
  const setup = () => {
    const setError = vi.fn();
    const reload = vi.fn();
    const hook = renderHook(() => useBacklogDraw({ setError, reload }));
    return { ...hook, setError, reload };
  };

  it.each([false, true])("queues activations while the first preview is loading, second has rows=%s", async hasRows => {
    let finish!: (value: unknown) => void;
    rpc.fetchBacklogPage.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(page(hasRows ? [ROW({ funding_package_id: "pkg-2" })] : []));
    const { result } = setup();
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.offer("pkg-1", "First");
      second = result.current.offer("pkg-2", "Second");
    });
    await act(async () => {
      finish(page([ROW()]));
      await first;
    });
    expect(result.current.backlog?.packageId).toBe("pkg-1");
    expect(rpc.fetchBacklogPage).toHaveBeenCalledOnce();
    await act(async () => {
      await result.current.dismiss();
      await second;
    });
    await waitFor(() => expect(rpc.fetchBacklogPage).toHaveBeenCalledTimes(2));
    expect(rpc.fetchBacklogPage).toHaveBeenLastCalledWith("pkg-2", WHOLE, expect.anything());
    await waitFor(() => expect(result.current.checking).toBeNull());
    expect(result.current.backlog?.packageId).toBe(hasRows ? "pkg-2" : undefined);
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
  });

  it("no rows → no dialog, nothing drawn", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([]));
    const { result } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    expect(rpc.fetchBacklogPage).toHaveBeenCalledWith("pkg-1", WHOLE, expect.objectContaining({
      offset: 0, limit: 50, sort: { key: "session_date", dir: "asc" },
    }));
    expect(result.current.backlog).toBeNull();
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
  });

  it("rows → the dialog opens with them", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    const { result } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    expect(result.current.backlog).toMatchObject({ packageId: "pkg-1", packageName: "10 lessons", drawn: null });
    expect(result.current.backlog!.initialPage.rows).toHaveLength(1);
  });

  it("a failed preview is said on the page, and opens nothing", async () => {
    rpc.fetchBacklogPage.mockRejectedValue(new Error("boom"));
    const { result, setError } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    expect(result.current.backlog).toBeNull();
    expect(setError).toHaveBeenCalledWith(expect.stringMatching(/10 lessons is active.*boom.*ad-hoc/));
  });

  it("Draw sends the previewed fingerprint once, and shows the draw's own count", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW(), ROW({ student_id: "s2" })]));
    rpc.drawPreviewedLessons.mockResolvedValue({ data: 1, error: null });
    const { result, reload } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    await act(() => result.current.draw());
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledTimes(1);
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledWith(DRAWN);
    expect(result.current.backlog!.drawn).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("locks the draw synchronously and prevents dismissal until the write settles", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    let finish!: (value: unknown) => void;
    rpc.drawPreviewedLessons.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { result, reload } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    let pending!: Promise<void[]>;
    act(() => {
      pending = Promise.all([result.current.draw(), result.current.draw(), result.current.dismiss()]);
    });
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledOnce();
    expect(result.current.backlog?.drawn).toBeNull();
    expect(result.current.drawing).toBe(true);
    await act(async () => {
      finish({ data: 1, error: null });
      await pending;
    });
    expect(result.current.backlog?.drawn).toBe(1);
    expect(result.current.drawing).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("a refused draw shows the DB's words and stays open", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    rpc.drawPreviewedLessons.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "this business does not draw packages at marking yet" },
    });
    const { result, reload } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    await act(() => result.current.draw());
    expect(result.current.backlog).toMatchObject({
      drawn: null,
      error: "this business does not draw packages at marking yet",
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("offer() marks its dialog as an activation", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    const { result } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    expect(result.current.backlog!.source).toBe("activation");
  });

  it("Keep as ad-hoc closes and writes nothing", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    const { result } = setup();
    await act(() => result.current.offer("pkg-1", "10 lessons"));
    await act(async () => { await result.current.dismiss(); });
    expect(result.current.backlog).toBeNull();
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
  });
});

describe("useBacklogDraw.check — the question asked again", () => {
  const setup = () => {
    const setError = vi.fn();
    const reload = vi.fn();
    const hook = renderHook(() => useBacklogDraw({ setError, reload }));
    return { ...hook, setError, reload };
  };

  it("rows → the dialog opens as a check; nothing drawn until Draw", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([ROW()]));
    const { result } = setup();
    await act(() => result.current.check("pkg-1", "10 lessons"));
    expect(rpc.fetchBacklogPage).toHaveBeenCalledWith("pkg-1", WHOLE, expect.objectContaining({
      offset: 0, limit: 50, sort: { key: "session_date", dir: "asc" },
    }));
    expect(result.current.backlog).toMatchObject({ packageId: "pkg-1", source: "check", drawn: null });
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
    rpc.drawPreviewedLessons.mockResolvedValue({ data: 1, error: null });
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledWith(DRAWN);
    expect(result.current.backlog!.drawn).toBe(1);
  });

  it("no rows → the dialog still opens, empty, so the answer is said", async () => {
    rpc.fetchBacklogPage.mockResolvedValue(page([]));
    const { result } = setup();
    await act(() => result.current.check("pkg-1", "10 lessons"));
    expect(result.current.backlog).toMatchObject({ initialPage: { rows: [] }, source: "check" });
  });

  it("a failed read is said on the page and opens nothing", async () => {
    rpc.fetchBacklogPage.mockRejectedValue(new Error("boom"));
    const { result, setError } = setup();
    await act(() => result.current.check("pkg-1", "10 lessons"));
    expect(result.current.backlog).toBeNull();
    expect(setError).toHaveBeenLastCalledWith(expect.stringMatching(/Checking 10 lessons.*boom.*Nothing was drawn/));
  });

  it("checking names the package while the read is in flight, then clears", async () => {
    let resolve!: (v: unknown) => void;
    rpc.fetchBacklogPage.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = setup();
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.check("pkg-1", "10 lessons");
    });
    expect(result.current.checking).toBe("pkg-1");
    await act(async () => {
      resolve(page([]));
      await pending;
    });
    expect(result.current.checking).toBeNull();
  });
});

describe("lessons that changed, and asking after an extension", () => {
  const window = { after: "2026-09-01", through: "2026-09-29" };
  const setup = async () => {
    const setError = vi.fn();
    const reload = vi.fn();
    const hook = renderHook(() => useBacklogDraw({ setError, reload }));
    await act(async () => {
      await hook.result.current.askAfterExtending({
        packageId: "pkg-1", packageName: "10 lessons", window, initialPage: page([ROW()]) as BacklogPage,
      });
    });
    return { ...hook, reload };
  };

  it("asks with the preview it was given and draws between the same two dates", async () => {
    rpc.drawPreviewedLessons.mockResolvedValue({ data: 1, error: null, status: 200 });
    const { result } = await setup();
    expect(rpc.fetchBacklogPage).not.toHaveBeenCalled();
    expect(result.current.backlog).toMatchObject({ source: "extension", window });
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons.mock.calls).toEqual([[
      { p_package: "pkg-1", p_after: window.after, p_through: window.through, p_fingerprint: FINGERPRINT },
    ]]);
  });

  it("changed lessons block Draw until they are checked again between the same dates", async () => {
    rpc.drawPreviewedLessons.mockResolvedValue({ data: null, status: 400,
      error: { code: "PK004", message: "Nothing was drawn. Check marked lessons again." } });
    const { result, reload } = await setup();
    await act(() => result.current.draw());
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledOnce();
    expect(result.current.backlog).toMatchObject({ drawn: null, stale: LESSONS_CHANGED });
    expect(reload).toHaveBeenCalledOnce();
    const fresh = page([ROW(), ROW({ student_id: "s2" })]);
    rpc.fetchBacklogPage.mockResolvedValue({ ...fresh, summary: { ...fresh.summary, fingerprint: "e".repeat(64) } });
    await act(() => result.current.recheck());
    expect(rpc.fetchBacklogPage).toHaveBeenCalledWith("pkg-1", window, expect.anything());
    expect(result.current.backlog).toMatchObject({ stale: null, version: 1 });
    expect(reload).toHaveBeenCalledTimes(2);
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons).toHaveBeenLastCalledWith(expect.objectContaining({ p_fingerprint: "e".repeat(64) }));
  });

  it.each([
    ["a dropped connection", () => Promise.resolve({ data: null, error: { message: "Failed to fetch", code: "" }, status: 0 })],
    ["a gateway failure", () => Promise.resolve({ data: null, error: { message: "<html>" }, status: 504 })],
    ["a thrown failure", () => Promise.reject(new Error("network"))],
    ["an unreadable count", () => Promise.resolve({ data: null, error: null, status: 200 })],
  ])("%s never claims nothing was drawn, refreshes the table and blocks a second Draw", async (_name, answer) => {
    rpc.drawPreviewedLessons.mockImplementation(answer);
    const { result, reload } = await setup();
    await act(() => result.current.draw());
    await act(() => result.current.draw());
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledOnce();
    expect(result.current.backlog?.stale).toContain("may or may not have been drawn");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("a failed recheck keeps Draw blocked", async () => {
    rpc.drawPreviewedLessons.mockRejectedValue(new Error("network"));
    rpc.fetchBacklogPage.mockRejectedValue(new Error("down"));
    const { result } = await setup();
    await act(() => result.current.draw());
    await act(() => result.current.recheck());
    await act(() => result.current.draw());
    expect(result.current.backlog?.stale).toContain("Could not check the lessons");
    expect(rpc.drawPreviewedLessons).toHaveBeenCalledOnce();
  });
});

describe("the activation census — both paths ask, after the write", () => {
  const shared = () => ({ setBusy: vi.fn(), setError: vi.fn(), reload: vi.fn(), onActivated: vi.fn() });
  const PENDING = { id: "pkg-9", name: "10 lessons", parent_id: "p1", product_id: "prod1", start_date: null } as unknown as Purchase;

  it("Confirm payment: activates, THEN asks about the activated package", async () => {
    const order: string[] = [];
    repo.activatePendingPurchase.mockImplementation(async () => { order.push("activate"); return { error: null }; });
    const s = shared();
    s.onActivated.mockImplementation(() => order.push("ask"));
    const { result } = renderHook(() => usePurchaseActions(s));
    await act(() => result.current.confirmPurchase(PENDING));
    expect(s.onActivated).toHaveBeenCalledWith("pkg-9", "10 lessons");
    expect(order).toEqual(["activate", "ask"]);
  });

  it("Confirm payment that fails asks nothing", async () => {
    repo.activatePendingPurchase.mockResolvedValue({ error: { message: "no" } });
    const s = shared();
    const { result } = renderHook(() => usePurchaseActions(s));
    await act(() => result.current.confirmPurchase(PENDING));
    expect(s.onActivated).not.toHaveBeenCalled();
  });

  it("Record a sale: inserts active, THEN asks about the new package by its returned id", async () => {
    repo.insertPurchase.mockResolvedValue({ data: { id: "pkg-new" }, error: null });
    const s = shared();
    const { result } = renderHook(() => useSale({ ...s, productName: () => "10 lessons" }));
    act(() => {
      result.current.setSaleModal(true);
      result.current.setSaleParent("p1");
      result.current.setSaleProduct("prod1");
    });
    await act(() => result.current.recordSale());
    expect(repo.insertPurchase).toHaveBeenCalledWith(expect.objectContaining({ status: "active" }));
    expect(s.onActivated).toHaveBeenCalledWith("pkg-new", "10 lessons");
  });

  it("a failed sale asks nothing", async () => {
    repo.insertPurchase.mockResolvedValue({ data: null, error: { message: "no" } });
    const s = shared();
    const { result } = renderHook(() => useSale({ ...s, productName: () => "10 lessons" }));
    act(() => {
      result.current.setSaleParent("p1");
      result.current.setSaleProduct("prod1");
    });
    await act(() => result.current.recordSale());
    expect(s.onActivated).not.toHaveBeenCalled();
  });
});
