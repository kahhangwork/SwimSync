import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadJoinCode: vi.fn() },
  rpc: { regenerateJoinCode: vi.fn() },
}));
vi.mock("../dao/business.repo", () => repo);
vi.mock("../dao/business.rpc", () => rpc);
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ tenantId: "t1", perms: { levels: { profile: "edit" } } }),
}));

import { JoinCodeCard } from "../ui/JoinCodeCard";
import { useJoinCode } from "./useJoinCode";

const loaded = async () => {
  const h = renderHook(() => useJoinCode());
  await waitFor(() => expect(h.result.current.code).toBe("SWIM-OLD1"));
  return h;
};

beforeEach(() => {
  vi.resetAllMocks();
  repo.loadJoinCode.mockResolvedValue({ data: { join_code: "SWIM-OLD1" }, error: null });
});

describe("useJoinCode", () => {
  it("shows the new code", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: "SWIM-NEW1", error: null });
    const h = await loaded();
    await act(() => h.result.current.regenerate());
    expect(rpc.regenerateJoinCode).toHaveBeenCalledWith("t1");
    expect(h.result.current.code).toBe("SWIM-NEW1");
  });

  it("shows why a new code was refused and keeps the old one", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: null, error: { message: "not allowed" } });
    const h = await loaded();
    await act(() => h.result.current.regenerate());
    expect(h.result.current.error).toContain("not allowed");
    expect(h.result.current.code).toBe("SWIM-OLD1");
  });

  const lostReply = [
    ["never answers", () => rpc.regenerateJoinCode.mockRejectedValue(new Error("offline"))],
    ["answers with a network error", () => rpc.regenerateJoinCode.mockResolvedValue({ data: null, error: { message: "Failed to fetch" }, status: 0 })],
  ] as const;

  it.each(lostReply)("shows the code the school now has when the server %s", async (_how, lose) => {
    const h = await loaded();
    lose();
    repo.loadJoinCode.mockResolvedValueOnce({ data: { join_code: "SWIM-OLD1" }, error: null }).mockResolvedValue({ data: { join_code: "SWIM-NEW1" }, error: null });
    await act(() => h.result.current.regenerate());
    expect(h.result.current).toMatchObject({ code: "SWIM-NEW1", error: null, regenerating: false });
  });

  it("says a new code was not made when the school still has the old one", async () => {
    const h = await loaded();
    lostReply[0][1]();
    await act(() => h.result.current.regenerate());
    expect(h.result.current).toMatchObject({ code: "SWIM-OLD1", error: "Could not make a new code: the connection was lost" });
  });

  it("hides the old code when it can't be confirmed, until Retry reads it", async () => {
    const h = await loaded();
    lostReply[0][1]();
    repo.loadJoinCode.mockResolvedValueOnce({ data: { join_code: "SWIM-OLD1" }, error: null }).mockRejectedValueOnce(new Error("offline"));
    await act(() => h.result.current.regenerate());
    expect(h.result.current.code).toBeNull();
    render(createElement(JoinCodeCard, h.result.current));
    expect(screen.getByRole("alert").textContent).toMatch(/^The join code is not confirmed\. A new one may have been made\./);
    expect(screen.queryByText("SWIM-OLD1")).toBeNull();
    repo.loadJoinCode.mockResolvedValue({ data: { join_code: "SWIM-NEW1" }, error: null });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(h.result.current).toMatchObject({ code: "SWIM-NEW1", error: null });
  });

  it("asks before replacing the code, and keeps it on no", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: "SWIM-NEW1", error: null });
    const h = await loaded();
    render(createElement(JoinCodeCard, h.result.current));
    const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
    await press("Generate a new code");
    expect(screen.getByText(/stops working at once, and/).textContent).toBe("SWIM-OLD1 stops working at once, and you can’t get it back.");
    await press("Keep this code");
    expect(rpc.regenerateJoinCode).not.toHaveBeenCalled();
    await press("Generate a new code");
    await press("Replace the code");
    expect(screen.queryByText(/stops working at once, and/)).toBeNull();
    expect(rpc.regenerateJoinCode.mock.calls).toEqual([["t1"]]);
    expect(h.result.current.code).toBe("SWIM-NEW1");
  });

  it("keeps a code that another admin has just made", async () => {
    const h = await loaded();
    repo.loadJoinCode.mockResolvedValue({ data: { join_code: "SWIM-THEIRS" }, error: null });
    await act(() => h.result.current.regenerate());
    expect(rpc.regenerateJoinCode).not.toHaveBeenCalled();
    expect(h.result.current).toMatchObject({ code: "SWIM-THEIRS", regenerating: false, error: "Someone already replaced the code. This is the new one." });
  });

  it("says when the code could not be loaded", async () => {
    repo.loadJoinCode.mockResolvedValue({ data: null, error: { message: "offline" } });
    const h = renderHook(() => useJoinCode());
    await waitFor(() => expect(h.result.current.error).toMatch(/could not load the join code/i));
    expect(h.result.current.code).toBeNull();
  });
});
