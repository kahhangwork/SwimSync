import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";


const holiday = { id: "h1", holiday_date: "2026-12-25", name: "Closure", void_count: 0 };
const page = { rows: [holiday], total: 1, scopeTotal: 80, offset: 0, revision: "a".repeat(64) };

function createDao() {
  return {
    myTenantId: vi.fn(),
    loadExtensionDays: vi.fn(),
    fetchHolidayPage: vi.fn(),
    fetchHolidayChoices: vi.fn(),
    markDayHoliday: vi.fn(),
    unmarkDayHoliday: vi.fn(),
    saveExtensionDays: vi.fn(),
    insertHoliday: vi.fn(),
    deleteHoliday: vi.fn(),
    upsertHolidays: vi.fn(),
  };
}

let dao: ReturnType<typeof createDao>;
vi.mock("../dao/holidays.repo", () => ({
  myTenantId: (...args: unknown[]) => dao.myTenantId(...args),
  loadExtensionDays: (...args: unknown[]) => dao.loadExtensionDays(...args),
  fetchHolidayPage: (...args: unknown[]) => dao.fetchHolidayPage(...args),
  fetchHolidayChoices: (...args: unknown[]) => dao.fetchHolidayChoices(...args),
  markDayHoliday: (...args: unknown[]) => dao.markDayHoliday(...args),
  unmarkDayHoliday: (...args: unknown[]) => dao.unmarkDayHoliday(...args),
  saveExtensionDays: (...args: unknown[]) => dao.saveExtensionDays(...args),
  insertHoliday: (...args: unknown[]) => dao.insertHoliday(...args),
  deleteHoliday: (...args: unknown[]) => dao.deleteHoliday(...args),
  upsertHolidays: (...args: unknown[]) => dao.upsertHolidays(...args),
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useHolidays test reached the real supabase client");
});

import { useHolidays } from "./useHolidays";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

beforeEach(() => {
  dao = createDao();
  dao.myTenantId.mockResolvedValue(null);
  dao.fetchHolidayPage.mockResolvedValue(page);
  dao.loadExtensionDays.mockResolvedValue(3);
  dao.insertHoliday.mockResolvedValue({ code: "23502", error: "null value in column tenant_id" });
  dao.upsertHolidays.mockResolvedValue({ count: null, error: "null value in column tenant_id" });
});

async function mounted() {
  const h = renderHook(() => useHolidays());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  return h;
}

describe("useHolidays with no business", () => {
  it("adding a holiday sends nothing and says the account has no business", async () => {
    const { result } = await mounted();
    act(() => {
      result.current.setNewDate("2026-12-25");
      result.current.setNewName("Christmas");
    });
    await act(async () => {
      await result.current.addHoliday();
    });
    expect(dao.insertHoliday).not.toHaveBeenCalled();
    expect(result.current.formError).toBe(NO_TENANT_MESSAGE);
    expect(result.current.busy).toBe(false);
  });

  it("importing a CSV sends nothing and says the account has no business", async () => {
    const { result } = await mounted();
    const file = { text: async () => "date,name\n2026-12-25,Christmas\n" };
    await act(async () => {
      await result.current.onCsvChosen({ target: { files: [file] } } as never);
    });
    expect(dao.upsertHolidays).not.toHaveBeenCalled();
    expect(result.current.error).toBe(NO_TENANT_MESSAGE);
    expect(result.current.busy).toBe(false);
  });
});

it("reloads the same filtered page after void and restore using fresh attendance counts", async () => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  expect(dao.fetchHolidayPage.mock.lastCall?.[0]).toMatchObject({
    sort: { key: "holiday_date", dir: "asc" }, offset: 0, limit: 50,
  });
  act(() => result.current.table.change({ search: "Closure" }));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const voided = { ...holiday, void_count: 2 };
  dao.fetchHolidayPage.mockResolvedValueOnce({ ...page, rows: [voided] });
  dao.markDayHoliday.mockResolvedValue({ count: 2, error: null });
  await act(async () => { await result.current.voidDay(holiday); });
  expect(dao.markDayHoliday).toHaveBeenCalledWith("business", holiday.holiday_date);
  await waitFor(() => expect(result.current.holidays).toEqual([voided]));
  dao.unmarkDayHoliday.mockResolvedValue({ count: 2, error: null });
  await act(async () => { await result.current.unvoidDay(voided); });
  expect(dao.unmarkDayHoliday).toHaveBeenCalledWith("business", holiday.holiday_date);
  await waitFor(() => expect(result.current.holidays).toEqual([holiday]));
  expect(dao.fetchHolidayPage.mock.calls.slice(1).map(([q]) => q.search)).toEqual(["Closure", "Closure", "Closure"]);
});

it("removes the selected ID and reloads even when the last match disappears", async () => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  expect(result.current.holidays).toEqual([holiday]);
  dao.deleteHoliday.mockResolvedValue(null);
  dao.fetchHolidayPage.mockResolvedValueOnce({ ...page, rows: [], total: 0, scopeTotal: 0 });
  await act(async () => { await result.current.removeHoliday(holiday); });
  expect(dao.deleteHoliday).toHaveBeenCalledWith(holiday.id);
  await waitFor(() => expect(result.current.holidays).toEqual([]));
  expect(result.current.loading).toBe(false);
  expect(result.current.loadFailed).toBe(false);
});

it("blocks extension writes until settings load and preserves the calendar on a settings error", async () => {
  dao.myTenantId.mockResolvedValue("business");
  dao.loadExtensionDays.mockResolvedValue(null);
  const { result } = await mounted();
  expect(result.current.holidays).toEqual([holiday]);
  expect(result.current.extensionUnavailable).toBe(true);
  await act(async () => { await result.current.saveExtDays(8); });
  expect(dao.saveExtensionDays).not.toHaveBeenCalled();
});
