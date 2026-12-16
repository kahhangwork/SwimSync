import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { rpc } = vi.hoisted(() => ({
  rpc: {
    familyActiveChildren: vi.fn(() =>
      Promise.resolve({
        children: [
          { student_id: "s1", full_name: "Ethan Tan", is_self: true },
          { student_id: "s2", full_name: "Mia Tan", is_self: false },
        ],
      })
    ),
    setStudentsActive: vi.fn(() => Promise.resolve({ error: undefined as string | undefined })),
    removeFromClass: vi.fn(() => Promise.resolve({ error: undefined as string | undefined })),
  },
}));
vi.mock("../dao/students.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useStudentStatus test reached the real supabase client");
});

import { useStudentStatus } from "./useStudentStatus";

const ethan = { id: "s1", full_name: "Ethan Tan" } as any;

describe("useStudentStatus — after Set inactive", () => {
  it("names the child and says where they went", async () => {
    const { result } = renderHook(() => useStudentStatus(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openInactive(ethan));
    await act(() => result.current.handleStatusChange(ethan, "inactive"));
    expect(result.current.flash).toBe("Ethan Tan set inactive. Find them under the Inactive filter.");
    act(() => result.current.dismissFlash());
    expect(result.current.flash).toBeNull();
  });

  it("names every sibling taken along", async () => {
    const { result } = renderHook(() => useStudentStatus(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openInactive(ethan));
    act(() => result.current.setTakeSiblings(true));
    await act(() => result.current.handleStatusChange(ethan, "inactive"));
    expect(result.current.flash).toBe("Ethan Tan and Mia Tan set inactive. Find them under the Inactive filter.");
  });

  it("says nothing on a refusal — the error says it instead", async () => {
    rpc.setStudentsActive.mockImplementationOnce(() => Promise.resolve({ error: "nope" }));
    const { result } = renderHook(() => useStudentStatus(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openInactive(ethan));
    await act(() => result.current.handleStatusChange(ethan, "inactive"));
    expect(result.current.flash ?? null).toBeNull();
    expect(result.current.actionError).toContain("nope");
  });
});

describe("useStudentStatus — Set active", () => {
  it("restores that child only, says what is left to do, and reloads", async () => {
    rpc.setStudentsActive.mockClear();
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useStudentStatus(reload));
    await act(() => result.current.setActive(ethan));
    expect(rpc.setStudentsActive).toHaveBeenCalledExactlyOnceWith(["s1"], true);
    expect(result.current.flash).toBe("Ethan Tan set active, in no class yet. Add them to one from Actions.");
    expect(result.current.busyId).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("shows a refusal and does not claim success", async () => {
    rpc.setStudentsActive.mockImplementationOnce(() => Promise.resolve({ error: "nope" }));
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useStudentStatus(reload));
    await act(() => result.current.setActive(ethan));
    expect(result.current.actionError).toBe("Could not update Ethan Tan: nope");
    expect(result.current.flash).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });
});
