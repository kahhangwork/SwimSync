import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { rpc } = vi.hoisted(() => ({
  rpc: {
    renameStudent: vi.fn(() => Promise.resolve({ data: null, error: null as { message: string } | null })),
  },
}));
vi.mock("../dao/students.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useRename test reached the real supabase client");
});

import { useRename } from "./useRename";

const kid = { id: "s1", full_name: "Kai" } as any;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useRename — the name goes through rename_student only", () => {
  it("handleRename sends rename_student with the trimmed name, closes and reloads", async () => {
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useRename(reload));
    act(() => result.current.openRename(kid));
    act(() => result.current.setRenameName("  Kai Tan  "));
    await act(() => result.current.handleRename());
    expect(rpc.renameStudent).toHaveBeenCalledTimes(1);
    expect(rpc.renameStudent).toHaveBeenCalledWith("s1", "Kai Tan");
    expect(result.current.renameFor).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a refusal from rename_student is shown verbatim and keeps the modal open without reloading", async () => {
    rpc.renameStudent.mockImplementationOnce(() =>
      Promise.resolve({ data: null, error: { message: "Kai Tan is already registered in this business." } })
    );
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useRename(reload));
    act(() => result.current.openRename(kid));
    act(() => result.current.setRenameName("Kai Tan"));
    await act(() => result.current.handleRename());
    expect(result.current.renameError).toBe("Kai Tan is already registered in this business.");
    expect(result.current.renameFor).toBe(kid);
    expect(reload).not.toHaveBeenCalled();
  });

  it("a blank name sends nothing", async () => {
    const { result } = renderHook(() => useRename(vi.fn(() => Promise.resolve())));
    act(() => result.current.openRename(kid));
    act(() => result.current.setRenameName("   "));
    await act(() => result.current.handleRename());
    expect(rpc.renameStudent).not.toHaveBeenCalled();
    expect(result.current.renameError).toBe("Enter a name.");
  });
});
