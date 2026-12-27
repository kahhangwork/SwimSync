import { useCallback, useEffect, useRef, useState } from "react";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { useLessonReview } from "@/components/LessonReview";
import { longDay } from "@/lib/longDay";
import { parseHolidaysCsv } from "./holidaysCsv";
import { restoredMessage } from "./restoredMessage";
import {
  deleteHoliday,
  insertHoliday,
  fetchHolidayPage,
  fetchHolidayChoices,
  fetchHolidayRecovery,
  markDayHoliday,
  myTenantId,
  restoreDayHoliday,
  upsertHolidays,
  type Holiday,
} from "../dao/holidays.repo";

import { useServerTable } from "@/components/useServerTable";
import type { CorrectionStatus, HolidayColumn, HolidayQuery, RecoveryCase } from "../types";

const initial: HolidayQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "holiday_date", dir: "asc" }, offset: 0, limit: 50,
};

export function useHolidays(canRecover = false) {
  const { enabled, review } = useLessonReview();
  const [recovery, setRecovery] = useState<{ date: string; cases: RecoveryCase[]; revision: number; selected?: string[] } | null>(null);
  const [correctionSaved, setCorrectionSaved] = useState(false);
  const choices = useCallback((query: HolidayQuery, column: HolidayColumn) =>
    fetchHolidayChoices(query, column, enabled), [enabled]);
  const table = useServerTable<Holiday, HolidayColumn, HolidayColumn, "all">(
    initial, fetchHolidayPage, choices,
  );
  const [settingsPending, setSettingsPending] = useState(true);
  const loading = settingsPending || table.pending;
  const loadFailed = table.error !== null;
  const holidays = loading || loadFailed ? [] : table.page?.rows ?? [];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tenantId, setTenantId] = useState<string | null>(null);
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
      setSettingsPending(false);
    }
    settings().catch(() => {
      if (!active) return;
      setError("Could not load holiday settings. Refresh the page to try again.");
      setSettingsPending(false);
    });
    return () => { active = false; };
  }, []);

  async function loadRecovery(date: string, refusal: string | null = null, selected?: string[]) {
    if (!tenantId || !canRecover) return;
    try {
      const cases = (await fetchHolidayRecovery(tenantId, date)).filter(row => !selected || selected.includes(row.class_id));
      setRecovery(current => cases.length ? { date, cases, selected, revision: (current?.revision ?? 0) + 1 } : null);
      if (refusal) setError(cases.length ? refusal : "No individual marks remain to correct. Classes in a closed month stay on record.");
    } catch {
      setRecovery(null);
      setError("Could not load individual lessons. Refresh the page and try Restore again.");
    }
  }

  async function reviewDay(action: "void" | "restore", date: string, selected?: string[]) {
    if (!tenantId || !enabled || (selected && !selected.length)) return;
    setBusy(true);
    setError(null);
    setVoidMsg(null);
    setCorrectionSaved(false);
    try {
      const result = await review(action, selected ? { date, classes: selected } : { date });
      if (result.confirmed) {
        setVoidMsg(`${action === "void" ? "Voided" : "Restored"} ${selected ? "lessons for the selected classes" : "lessons"} on ${longDay(date)}.`);
        table.reload();
      } else if (action === "restore" && result.code === "HD004") {
        if (!canRecover) {
          const scope = selected ? "The selected classes" : "The whole day";
          setError(`${scope} cannot be restored. Ask an administrator with Operations and Billing edit access to review individual lessons.`);
          return;
        }
        await loadRecovery(date, selected ? "Review the selected lessons individually." : result.error ?? "The whole day cannot be restored.", selected);
      } else {
        setError(result.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function correctLesson(row: RecoveryCase, status: CorrectionStatus, reason: string) {
    if (!enabled || !canRecover || !tenantId || !recovery || !reason.trim()) return;
    setBusy(true);
    setVoidMsg(null);
    setError(null);
    try {
      const result = await review("correct", {
        student: row.student_id, session: row.lesson_session_id, status, reason: reason.trim(),
      });
      if (!result.confirmed) return result;
      setVoidMsg(`Corrected attendance for ${row.title} on ${longDay(recovery.date)}.`);
      setCorrectionSaved(true);
      await loadRecovery(recovery.date, null, recovery.selected);
      table.reload();
    } finally {
      setBusy(false);
    }
  }

  async function voidDay(h: Holiday) {
    if (!tenantId) return;
    if (enabled) return reviewDay("void", h.holiday_date);
    setBusy(true);
    setError(null);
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
    if (enabled) return reviewDay("restore", h.holiday_date);
    setBusy(true);
    setError(null);
    setVoidMsg(null);
    const { day, error: err } = await restoreDayHoliday(tenantId, h.holiday_date);
    setBusy(false);
    if (err !== null) {
      setError(err);
      return;
    }
    setVoidMsg(restoredMessage(h.holiday_date, day));
    table.reload();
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
    setError(null);
    setVoidMsg(null);
    const { code, error: err } = await deleteHoliday(h.id);
    setBusy(false);
    if (err) {
      const restore = enabled ? "Some classes are still closed. Use Choose classes, then Restore classes before removing the holiday." : err;
      setError(code === "HD001" ? restore : "Could not remove that holiday.");
    }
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
    voidMsg,
    table,
    tenantAvailable: !!tenantId,
    tenantId,
    reviewDay,
    addModal,
    newDate,
    newName,
    formError,
    importResult,
    fileInput,
    setNewDate,
    setNewName,
    setAddModal,
    voidDay,
    unvoidDay,
    recovery,
    correctionSaved,
    closeRecovery: () => { setRecovery(null); setError(null); },
    correctLesson,
    addHoliday,
    removeHoliday,
    onCsvChosen,
    openAddModal,
  };
}

export type HolidaysState = ReturnType<typeof useHolidays>;
