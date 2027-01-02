const mockRpc = jest.fn();
jest.mock("./supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a) },
}));

import { fetchCoveredOutSessions, fetchIsMainOnSession } from "./sessionMainCoach";
import { MAX_PROBE } from "./coachRoster";

beforeEach(() => {
  mockRpc.mockReset();
});

describe("fetchIsMainOnSession fails towards TRUE", () => {
  it("sessionMainCoach: an explicit false is the only false", async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await expect(fetchIsMainOnSession("s1")).resolves.toBe(false);
    expect(mockRpc).toHaveBeenCalledWith("coach_is_main_on_session", { p_session_id: "s1" });
  });

  it("sessionMainCoach: an rpc error answers true", async () => {
    mockRpc.mockResolvedValue({ data: false, error: { message: "function does not exist" } });
    await expect(fetchIsMainOnSession("s1")).resolves.toBe(true);
  });

  it("sessionMainCoach: a rejected rpc answers true", async () => {
    mockRpc.mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchIsMainOnSession("s1")).resolves.toBe(true);
  });

  it.each([
    ["null", null],
    ["string", "false"],
    ["zero", 0],
    ["undefined", undefined],
  ])("sessionMainCoach: non-boolean data (%s) answers true", async (_label, data) => {
    mockRpc.mockResolvedValue({ data, error: null });
    await expect(fetchIsMainOnSession("s1")).resolves.toBe(true);
  });
});

describe("fetchCoveredOutSessions fails towards the EMPTY set", () => {
  it("sessionMainCoach: the ids I am not main on are the covered-out set", async () => {
    mockRpc.mockResolvedValue({ data: ["a"], error: null });
    const out = await fetchCoveredOutSessions(["a", "b", "a"]);
    expect([...out]).toEqual(["b"]);
    expect(mockRpc).toHaveBeenCalledWith("sessions_i_am_main_on", { p_session_ids: ["a", "b"] });
  });

  it("sessionMainCoach: an rpc error is the empty set", async () => {
    mockRpc.mockResolvedValue({ data: [], error: { message: "permission denied" } });
    await expect(fetchCoveredOutSessions(["a", "b"])).resolves.toEqual(new Set());
  });

  it("sessionMainCoach: a rejected rpc is the empty set", async () => {
    mockRpc.mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchCoveredOutSessions(["a", "b"])).resolves.toEqual(new Set());
  });

  it("sessionMainCoach: non-array data is the empty set", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchCoveredOutSessions(["a", "b"])).resolves.toEqual(new Set());
  });

  it("sessionMainCoach: an answer naming an unasked id routes through coveredOutFrom to the empty set", async () => {
    mockRpc.mockResolvedValue({ data: ["a", "zzz"], error: null });
    await expect(fetchCoveredOutSessions(["a", "b"])).resolves.toEqual(new Set());
  });

  it("sessionMainCoach: an answer of row objects routes through coveredOutFrom to the empty set", async () => {
    mockRpc.mockResolvedValue({ data: [{ id: "a" }], error: null });
    await expect(fetchCoveredOutSessions(["a", "b"])).resolves.toEqual(new Set());
  });

  it("sessionMainCoach: over the cap never makes the round trip", async () => {
    const ids = Array.from({ length: MAX_PROBE + 1 }, (_, i) => `s${i}`);
    await expect(fetchCoveredOutSessions(ids)).resolves.toEqual(new Set());
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("sessionMainCoach: an empty probe never makes the round trip", async () => {
    await expect(fetchCoveredOutSessions([])).resolves.toEqual(new Set());
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
