import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { dao } = vi.hoisted(() => ({
  dao: { insertCoachRate: vi.fn() },
}));

vi.mock("../dao/coaches.repo", () => dao);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useRateEditor test reached the real supabase client");
});

import { useRateEditor } from "./useRateEditor";

const refresh = vi.fn().mockResolvedValue(undefined);
const setBusy = vi.fn();
const setMessage = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  dao.insertCoachRate.mockResolvedValue({ error: null });
});

async function save(amount: string, unit = "60", from = "2026-12-01") {
  const { result } = renderHook(() => useRateEditor(refresh, setBusy, setMessage));
  act(() => {
    result.current.setRateAmount(amount);
    result.current.setRateUnit(unit);
    result.current.setRateFrom(from);
  });
  await act(async () => {
    await result.current.handleSaveRate("coach-1");
  });
}

describe("useRateEditor never saves a $0 rate from an empty field (§7.22: Number(\"\") is 0)", () => {
  it.each(["", "   "])("amount %j sends nothing and asks for an amount", async (amount) => {
    await save(amount);
    expect(dao.insertCoachRate).not.toHaveBeenCalled();
    expect(setMessage).toHaveBeenCalledWith("Enter a rate amount and the date it takes effect.");
  });

  it.each(["0", "-5", "abc"])("amount %j sends nothing", async (amount) => {
    await save(amount);
    expect(dao.insertCoachRate).not.toHaveBeenCalled();
    expect(setMessage).toHaveBeenCalledWith("Rate and minutes must both be greater than zero.");
  });

  it.each(["0.004", "30.555"])("amount %j is refused, not rounded by the database", async (amount) => {
    await save(amount);
    expect(dao.insertCoachRate).not.toHaveBeenCalled();
    expect(setMessage).toHaveBeenCalledWith("Use no more than 2 decimal places in the rate.");
  });

  it.each(["0.29", "1.15", "33.5"])("amount %j has 2 decimals or fewer and is saved as typed", async (amount) => {
    await save(amount);
    expect(dao.insertCoachRate).toHaveBeenCalledWith(expect.objectContaining({ amount: Number(amount) }));
  });

  it("a blank minutes field sends nothing", async () => {
    await save("30", "");
    expect(dao.insertCoachRate).not.toHaveBeenCalled();
  });

  it("a real amount inserts one dated row with its role", async () => {
    await save("30");
    expect(dao.insertCoachRate).toHaveBeenCalledWith({
      coach_id: "coach-1",
      amount: 30,
      unit_minutes: 60,
      effective_from: "2026-12-01",
      role: "main",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
});

it("releases the editor and warns before retrying a rate after a rejected request", async () => {
  dao.insertCoachRate.mockRejectedValueOnce(new Error("offline"));
  await save("30");
  expect(setBusy.mock.lastCall).toEqual([false]);
  expect(setMessage.mock.lastCall?.[0]).toMatch(/check/i);
  expect(refresh).not.toHaveBeenCalled();
});

it.each([0, 408, 500, 504])("reports status %i as an unknown rate outcome", async status => {
  dao.insertCoachRate.mockResolvedValueOnce({ status, error: { message: "Failed to fetch" } });
  await save("30");
  expect(setMessage.mock.lastCall?.[0]).toMatch(/check/i);
  expect(refresh).not.toHaveBeenCalled();
});

it.each([400, 409])("preserves the server refusal for status %i", async status => {
  dao.insertCoachRate.mockResolvedValueOnce({ status, error: { message: "Refused" } });
  await save("30");
  expect(setMessage.mock.lastCall?.[0]).toContain("Refused");
});
