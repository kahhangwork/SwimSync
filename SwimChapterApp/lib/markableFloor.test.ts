const mockRpc = jest.fn();
jest.mock("./supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a) },
}));

import { fetchMarkableFloor } from "./markableFloor";
import * as rosterRpc from "@/features/roster/dao/roster.rpc";
import * as scheduleRpc from "@/features/mark-attendance/dao/schedule.rpc";

let consoleSpies: jest.SpyInstance[] = [];

beforeEach(() => {
  mockRpc.mockReset();
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    jest.spyOn(console, m).mockImplementation(() => {})
  );
});

afterEach(() => {
  for (const s of consoleSpies) {
    expect(s).not.toHaveBeenCalled();
    s.mockRestore();
  }
});

describe("fetchMarkableFloor", () => {
  it("markableFloor: a well-formed date is returned as-is", async () => {
    mockRpc.mockResolvedValue({ data: "2026-10-01", error: null });
    await expect(fetchMarkableFloor()).resolves.toBe("2026-10-01");
    expect(mockRpc).toHaveBeenCalledWith("markable_window_start");
  });

  it("markableFloor: an rpc error resolves null", async () => {
    mockRpc.mockResolvedValue({ data: "2026-10-01", error: { message: "permission denied" } });
    await expect(fetchMarkableFloor()).resolves.toBeNull();
  });

  it("markableFloor: a rejected rpc resolves null and never rejects", async () => {
    mockRpc.mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchMarkableFloor()).resolves.toBeNull();
  });

  it("markableFloor: a synchronous throw resolves null", async () => {
    mockRpc.mockImplementation(() => {
      throw new Error("boom");
    });
    await expect(fetchMarkableFloor()).resolves.toBeNull();
  });

  it.each([
    ["timestamp", "2026-10-01T00:00:00+08:00"],
    ["number", 20261001],
    ["null", null],
    ["object", { date: "2026-10-01" }],
    ["short", "2026-1-1"],
  ])("markableFloor: garbage data (%s) resolves null", async (_label, data) => {
    mockRpc.mockResolvedValue({ data, error: null });
    await expect(fetchMarkableFloor()).resolves.toBeNull();
  });
});

describe("markableFloor dao re-exports", () => {
  it("markableFloor: roster and schedule rpc re-export the lib function unwrapped", () => {
    expect(rosterRpc.fetchMarkableFloor).toBe(fetchMarkableFloor);
    expect(scheduleRpc.fetchMarkableFloor).toBe(fetchMarkableFloor);
  });
});
