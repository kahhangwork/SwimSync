import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";


const holiday = { id: "h1", holiday_date: "2026-12-25", name: "Closure", void_count: 0 };
const page = { rows: [holiday], total: 1, scopeTotal: 80, offset: 0, revision: "a".repeat(64) };

function createDao() {
  return {
    myTenantId: vi.fn(),
    fetchHolidayPage: vi.fn(),
    fetchHolidayChoices: vi.fn(),
    markDayHoliday: vi.fn(),
    restoreDayHoliday: vi.fn(),
    insertHoliday: vi.fn(),
    deleteHoliday: vi.fn(),
    upsertHolidays: vi.fn(),
  };
}

let dao: ReturnType<typeof createDao>;
vi.mock("../dao/holidays.repo", () => ({
  myTenantId: (...args: unknown[]) => dao.myTenantId(...args),
  fetchHolidayPage: (...args: unknown[]) => dao.fetchHolidayPage(...args),
  fetchHolidayChoices: (...args: unknown[]) => dao.fetchHolidayChoices(...args),
  markDayHoliday: (...args: unknown[]) => dao.markDayHoliday(...args),
  restoreDayHoliday: (...args: unknown[]) => dao.restoreDayHoliday(...args),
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
  dao.restoreDayHoliday.mockResolvedValue({ day: { restored: 2, unsaved: 0, invoiced: [] }, error: null });
  await act(async () => { await result.current.unvoidDay(voided); });
  expect(dao.restoreDayHoliday).toHaveBeenCalledWith("business", holiday.holiday_date);
  await waitFor(() => expect(result.current.holidays).toEqual([holiday]));
  expect(dao.fetchHolidayPage.mock.calls.slice(1).map(([q]) => q.search)).toEqual(["Closure", "Closure", "Closure"]);
});

it("removes the selected ID and reloads even when the last match disappears", async () => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  expect(result.current.holidays).toEqual([holiday]);
  dao.deleteHoliday.mockResolvedValue({ code: null, error: null });
  dao.fetchHolidayPage.mockResolvedValueOnce({ ...page, rows: [], total: 0, scopeTotal: 0 });
  await act(async () => { await result.current.removeHoliday(holiday); });
  expect(dao.deleteHoliday).toHaveBeenCalledWith(holiday.id);
  await waitFor(() => expect(result.current.holidays).toEqual([]));
  expect(result.current.loading).toBe(false);
  expect(result.current.loadFailed).toBe(false);
});

it.each([
  ["HD001", "The lessons on 25 Dec 2026 are still voided. Press Restore first, then remove the holiday."],
  ["42501", "Could not remove that holiday."],
])("says why a holiday was not removed (%s)", async (code, shown) => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  dao.deleteHoliday.mockResolvedValue({
    code, error: "The lessons on 25 Dec 2026 are still voided. Press Restore first, then remove the holiday.",
  });
  await act(async () => { await result.current.removeHoliday(holiday); });
  expect(result.current.error).toBe(shown);
});

it("shows why Restore was refused, then clears it and counts the marks once it works", async () => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  const past = { ...holiday, holiday_date: "2020-01-01", void_count: 9 };
  dao.restoreDayHoliday.mockResolvedValueOnce({ day: null, error: "Nothing was restored. An invoice has already used Ann's credit note." });
  await act(async () => { await result.current.unvoidDay(past); });
  expect(result.current.error).toBe("Nothing was restored. An invoice has already used Ann's credit note.");
  expect(result.current.voidMsg).toBeNull();
  dao.restoreDayHoliday.mockResolvedValueOnce({ day: { restored: 1, unsaved: 2, invoiced: [] }, error: null });
  await act(async () => { await result.current.unvoidDay(past); });
  expect(result.current.error).toBeNull();
  expect(result.current.voidMsg).toBe(
    "Brought back 1 mark on Wed 1 Jan 2020. 2 attendance records had no saved mark, so enter those marks again.");
});

it("does not ask for any marks when another tab already restored the day", async () => {
  dao.myTenantId.mockResolvedValue("business");
  const { result } = await mounted();
  dao.restoreDayHoliday.mockResolvedValue({ day: { restored: 0, unsaved: 0, invoiced: [] }, error: null });
  await act(async () => { await result.current.unvoidDay({ ...holiday, holiday_date: "2020-01-01", void_count: 3 }); });
  expect(result.current.voidMsg).toBe("The lessons on Wed 1 Jan 2020 are already restored.");
});
