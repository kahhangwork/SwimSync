import { useEffect, useRef, useState } from "react";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { parseHolidaysCsv } from "./holidaysCsv";
import { clampExtDays } from "./holidayRows";
import {
  deleteHoliday,
  insertHoliday,
  loadExtensionDays,
  fetchHolidayPage,
  fetchHolidayChoices,
  markDayHoliday,
  myTenantId,
  saveExtensionDays,
  unmarkDayHoliday,
  upsertHolidays,
  type Holiday,
} from "../dao/holidays.repo";

import { useServerTable } from "@/components/useServerTable";
import type { HolidayColumn, HolidayQuery } from "../types";

const initial: HolidayQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "holiday_date", dir: "asc" }, offset: 0, limit: 50,
};

export function useHolidays() {
  const table = useServerTable<Holiday, HolidayColumn, HolidayColumn, "all">(
    initial, fetchHolidayPage, fetchHolidayChoices,
  );
  const [settingsPending, setSettingsPending] = useState(true);
  const loading = settingsPending || table.pending;
  const loadFailed = table.error !== null;
  const holidays = loading || loadFailed ? [] : table.page?.rows ?? [];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [extDays, setExtDays] = useState<number | null>(null);
  const extensionUnavailable = extDays === null;
  const [voidMsg, setVoidMsg] = useState<string | null>(null);

  const [addModal, setAddModal] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [newName, setNewName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [importResult, setImportResult] = useState<{ added: number; errors: string[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    async function settings() {
      const tenant = await myTenantId();
      if (!active) return;
      setTenantId(tenant);
      if (!tenant) setError(NO_TENANT_MESSAGE);
      const ext = tenant ? await loadExtensionDays(tenant) : null;
      if (!active) return;
      if (ext !== null) setExtDays(ext);
      setSettingsPending(false);
    }
    settings().catch(() => {
      if (!active) return;
      setError("Could not load holiday settings. Refresh the page to try again.");
      setSettingsPending(false);
    });
    return () => { active = false; };
  }, []);

  async function voidDay(h: Holiday) {
    if (!tenantId) return;
    setBusy(true);
    setVoidMsg(null);
    const { count, error: err } = await markDayHoliday(tenantId, h.holiday_date);
    setBusy(false);
    if (err) {
      setError(err || "Could not void that day.");
      return;
    }
    setVoidMsg(`Voided ${count ?? 0} attendance record${count === 1 ? "" : "s"} on ${h.holiday_date}.`);
    table.reload();
  }

  async function unvoidDay(h: Holiday) {
    if (!tenantId) return;
    setBusy(true);
    setVoidMsg(null);
    const { count, error: err } = await unmarkDayHoliday(tenantId, h.holiday_date);
    setBusy(false);
    if (err) {
      setError(err || "Could not un-void that day.");
      return;
    }
    setVoidMsg(`Restored ${count ?? 0} attendance record${count === 1 ? "" : "s"} on ${h.holiday_date}.`);
    table.reload();
  }

  async function saveExtDays(next: number) {
    if (!tenantId || extensionUnavailable) return;
    const clamped = clampExtDays(next);
    setExtDays(clamped);
    const err = await saveExtensionDays(tenantId, clamped);
    if (err) setError("Could not save the extension days. Please try again.");
  }

  async function addHoliday() {
    if (!newDate) return setFormError("Pick a date.");
    if (!newName.trim()) return setFormError("Give the holiday a name.");
    setBusy(true);
    setFormError(null);
    const tenant_id = await myTenantId();
    if (!tenant_id) {
      setBusy(false);
      return setFormError(NO_TENANT_MESSAGE);
    }
    const { code, error: err } = await insertHoliday(tenant_id, newDate, newName.trim());
    setBusy(false);
    if (err) {
      setFormError(code === "23505" ? "You already have a holiday on that date." : "Could not add that holiday.");
      return;
    }
    setAddModal(false);
    setNewDate("");
    setNewName("");
    table.reload();
  }

  async function removeHoliday(h: Holiday) {
    setBusy(true);
    const err = await deleteHoliday(h.id);
    setBusy(false);
    if (err) setError("Could not remove that holiday.");
    table.reload();
  }

  async function onCsvChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;

    setBusy(true);
    setError(null);
    setImportResult(null);
    const text = await file.text();
    const { holidays: rows, errors } = parseHolidaysCsv(text);

    let added = 0;
    if (rows.length > 0) {
      const tenant_id = await myTenantId();
      if (!tenant_id) {
        setBusy(false);
        setError(NO_TENANT_MESSAGE);
        return;
      }
      const { count, error: err } = await upsertHolidays(
        rows.map((r) => ({ tenant_id, holiday_date: r.date, name: r.name }))
      );
      if (err) {
        setBusy(false);
        setError("Could not import that file.");
        return;
      }
      added = count ?? rows.length;
    }

    setBusy(false);
    setImportResult({ added, errors });
    table.reload();
  }

  function openAddModal() {
    setNewDate("");
    setNewName("");
    setFormError(null);
    setAddModal(true);
  }

  return {
    holidays,
    loading,
    loadFailed,
    error,
    busy,
    extDays,
    voidMsg,
    table,
    settingsPending,
    extensionUnavailable,
    tenantAvailable: !!tenantId,
    addModal,
    newDate,
    newName,
    formError,
    importResult,
    fileInput,
    setExtDays,
    setNewDate,
    setNewName,
    setAddModal,
    saveExtDays,
    voidDay,
    unvoidDay,
    addHoliday,
    removeHoliday,
    onCsvChosen,
    openAddModal,
  };
}

export type HolidaysState = ReturnType<typeof useHolidays>;
