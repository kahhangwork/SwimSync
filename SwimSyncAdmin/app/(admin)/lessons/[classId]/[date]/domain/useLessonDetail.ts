"use client";


import { useRosterTable } from "./useRosterTable";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { dayOfWeekOf, todayInSg } from "@/lib/lessonDates";
import { isFull } from "@/lib/calendarLessons";
import { attributeLessons, termsCoachOn, type AbsenceRow, type ClassRateRow, type ClassShadowRow, type SubstituteRow } from "@/lib/lessonAttribution";
import { fetchMarkableFloor, loadAbsenceNotices, loadGuestsNow, loadLessonReads, loadMarksNow, loadSessionReads, loadStudentPicker } from "../dao/lessonDetail.repo";
import type { MarkNowRow } from "../dao/lessonDetail.repo";
import { lessonMarkability, type DbStatus } from "./lessonMarking";
import { buildRoster, classInfoFrom, coachListFrom, eligibleKidsFrom, markedFrom, newlyTold, noticesFrom, startingMarks, trialKidsFrom } from "./lessonDetailRows";
import { firstLoadError, SIGNED_OUT_MESSAGE } from "./lessonLoadErrors";
import type { ClassInfo, CoachOpt, EligibleKid, Marked, Marks, Notices, RosterRow } from "../types";

export type LessonNow = { notices: Notices; marks: ReadonlyMap<string, MarkNowRow>; gone: RosterRow[] };

export function useLessonDetail(classId: string, date: string) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cls, setCls] = useState<ClassInfo | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState<{ reason: string | null } | null>(null);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const table = useRosterTable(roster);
  const [notices, setNotices] = useState<Notices>(new Map());
  const [choices, setDraft] = useState<Marks>({});
  const [coaches, setCoaches] = useState<CoachOpt[]>([]);
  const [attr, setAttr] = useState<{ mainId: string | null; isCover: boolean; subRowId: string | null; shadowIds: string[] } | null>(null);
  const [termsCoachId, setTermsCoachId] = useState<string | null>(null);
  const [floor, setFloor] = useState<string | null>(null);
  const [actorId, setActorId] = useState<string | null>(null);
  const [holidayDays, setHolidayDays] = useState<number>(7);
  const [pickerTick, setPickerTick] = useState(0);
  const [picker, setPicker] = useState<{
    key: symbol;
    kids: EligibleKid[];
    trialKids: ReturnType<typeof trialKidsFrom>;
    error: string | null;
  }>();
  const [reloadTick, setReloadTick] = useState(0);

  const today = todayInSg();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

  const canBook = validDate && date >= today;
  const pickerKey = useMemo(() => Symbol(), [classId, date, reloadTick, pickerTick]);
  const currentPicker = picker?.key === pickerKey ? picker : undefined;

  useEffect(() => {
    if (!canBook) return;
    let stale = false;
    async function readStudents() {
      try {
        const { data, error } = await loadStudentPicker();
        if (stale) return;
        if (error || !data) throw new Error("Incomplete student list");
        setPicker({ key: pickerKey, kids: eligibleKidsFrom(data), trialKids: trialKidsFrom(data), error: null });
      } catch {
        if (!stale) setPicker({ key: pickerKey, kids: [], trialKids: [], error: "Could not load students for guest bookings." });
      }
    }
    void readStudents();
    return () => { stale = true; };
  }, [pickerKey, canBook]);

  useEffect(() => {
    if (!validDate) {
      setLoading(false);
      setLoadError("That date isn't valid.");
      return;
    }
    let stale = false;
    setLoading(true);
    setLoadError(null);
    (async () => {
      const floorP = fetchMarkableFloor();
      const [sessRes, clsRes, sessionRes, coachesRes, enrolRes, trialsRes, makeupsRes, ratesRes, shadowsRes, tenantRes, noticesRes] =
        await loadLessonReads(classId, date);
      if (stale) return;

      const firstErr = firstLoadError([
        clsRes, sessionRes, coachesRes, enrolRes, trialsRes, makeupsRes, ratesRes, shadowsRes,
        sessRes, tenantRes, noticesRes,
      ]);
      if (firstErr) {
        setLoadError(firstErr);
        setLoading(false);
        return;
      }
      if (!clsRes.data) {
        setLoadError("That class does not exist, or is not in your business.");
        setLoading(false);
        return;
      }
      const sess = sessRes.data;
      if (!sess.session) {
        setLoadError(SIGNED_OUT_MESSAGE);
        setLoading(false);
        return;
      }

      const c = clsRes.data;
      const info: ClassInfo = classInfoFrom(c);
      setCls(info);
      setActorId(sess.session?.user.id ?? null);
      setHolidayDays(Number(tenantRes.data?.holiday_extension_days ?? 7));
      const sid = (sessionRes.data?.id as string | undefined) ?? null;
      setSessionId(sid);
      const sessRow = sessionRes.data as { cancelled_at?: string | null; cancellation_reason?: string | null } | null;
      setCancelled(sessRow?.cancelled_at ? { reason: sessRow.cancellation_reason ?? null } : null);

      const coachList: CoachOpt[] = coachListFrom(coachesRes.data ?? []);
      setCoaches(coachList);

      let marks = new Map<string, DbStatus>();
      let marked = new Map<string, Marked>();
      let subs: SubstituteRow[] = [];
      let subRowId: string | null = null;
      let absences: AbsenceRow[] = [];
      if (sid) {
        const [attRes, subRes, absRes] = await loadSessionReads(sid);
        if (stale) return;
        const sessionErr = firstLoadError([attRes, subRes, absRes]);
        if (sessionErr) {
          setLoadError(sessionErr);
          setLoading(false);
          return;
        }
        marks = new Map((attRes.data ?? []).map((a) => [a.student_id, a.status as DbStatus]));
        marked = new Map((attRes.data ?? []).map((a) => [a.student_id, markedFrom(a)]));
        subs = (subRes.data ?? []).map((s) => ({ lesson_session_id: s.lesson_session_id, coach_id: s.coach_id }));
        subRowId = (subRes.data ?? [])[0]?.id ?? null;
        absences = (absRes.data ?? []) as AbsenceRow[];
      }

      const rows: RosterRow[] = buildRoster({
        date,
        enrolments: enrolRes.data ?? [],
        trials: trialsRes.data ?? [],
        makeups: makeupsRes.data ?? [],
        marks,
        marked,
      });
      setRoster(rows);
      setNotices(noticesFrom(noticesRes.data ?? []));
      setDraft({});

      const a = attributeLessons({
        lessons: [{ lesson_session_id: sid ?? "pending", class_id: classId, session_date: date }],
        substitutes: subs,
        classRates: (ratesRes.data ?? []) as ClassRateRow[],
        shadows: (shadowsRes.data ?? []) as ClassShadowRow[],
        absences,
      }).get(sid ?? "pending");
      setAttr({ mainId: a?.main_coach_id ?? null, isCover: a?.is_cover ?? false, subRowId, shadowIds: a?.shadow_coach_ids ?? [] });
      setTermsCoachId(termsCoachOn((ratesRes.data ?? []) as ClassRateRow[], classId, date));

      const loadedFloor = await floorP;
      if (stale) return;
      setFloor(loadedFloor);
      setLoading(false);
    })();
    return () => {
      stale = true;
    };
  }, [classId, date, validDate, reloadTick]);

  const withoutToldAgain = (d: Marks, current: Notices) => {
    const fresh = newlyTold(notices, current);
    return Object.fromEntries(Object.entries(d).filter(([id, mark]) => mark === "absent" || !fresh.has(id)));
  };

  const readNotices = useGuardedLoad(async (isStale, show: (current: Notices) => void) => {
    const { data } = await loadAbsenceNotices(classId, date);
    if (isStale() || !data) return;
    const current = noticesFrom(data);
    setNotices(current);
    setDraft((d) => withoutToldAgain(d, current));
    show(current);
  });

  const refreshNotices = useCallback(async () => {
    let read: Notices | null = null;
    await readNotices((current) => { read = current; });
    return read as Notices | null;
  }, [readNotices]);

  const readChanges = useGuardedLoad(async (isStale, sid: string, show: (now: LessonNow) => void) => {
    const [{ data: told }, { data }, guests] = await Promise.all([
      loadAbsenceNotices(classId, date), loadMarksNow(sid), loadGuestsNow(classId, date),
    ]);
    if (isStale() || !told || !data || !guests) return;
    const current = noticesFrom(told);
    const now = new Map<string, MarkNowRow>(data.map((m) => [m.student_id, m]));
    const rows = roster
      .map((r) => {
        const mark = now.get(r.studentId);
        return { ...r, prev: (mark?.status as DbStatus | undefined) ?? null, marked: mark && markedFrom(mark) };
      })
      .filter((r) => r.prev !== null || r.bookingId === null || guests.has(r.bookingId));
    const kept = new Set(rows.filter((r) => r.prev === roster.find((o) => o.studentId === r.studentId)?.prev).map((r) => r.studentId));
    setSessionId(sid);
    setRoster(rows);
    setNotices(current);
    setDraft((d) => Object.fromEntries(Object.entries(withoutToldAgain(d, current)).filter(([id]) => kept.has(id))));
    show({ notices: current, marks: now, gone: roster.filter((r) => !rows.some((k) => k.studentId === r.studentId)) });
  });

  const refreshLesson = useCallback(async (sid: string) => {
    let read: LessonNow | null = null;
    await readChanges(sid, (now) => { read = now; });
    return read as LessonNow | null;
  }, [readChanges]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick(t => t + 1);
  }, []);

  const markability = useMemo(
    () =>
      cls
        ? lessonMarkability({ date, today, classDayOfWeek: cls.day_of_week, classTitle: cls.title, sessionExists: sessionId !== null, windowFloor: floor })
        : null,
    [cls, date, today, sessionId, floor]
  );
  const newRowsAllowed = markability?.ok ?? false;
  const notALesson = !!cls && !sessionId && dayOfWeekOf(date) !== cls.day_of_week;
  const isFuture = date > today;

  const enrolledCount = roster.filter((r) => r.expected && r.bookingId === null).length;
  const guestCount = roster.filter((r) => r.expected && r.bookingId !== null).length;
  const full = !!cls && isFull(enrolledCount, guestCount, cls.capacity);

  const fillsAbsent = !cancelled && (isFuture || newRowsAllowed);
  const base = useMemo(
    () => startingMarks(roster, notices, fillsAbsent),
    [roster, notices, fillsAbsent]
  );
  const draft = useMemo<Marks>(() => ({ ...base, ...choices }), [base, choices]);
  const dirty = roster.some((r) => draft[r.studentId] !== base[r.studentId]);
  const mainName = coaches.find((c) => c.id === attr?.mainId)?.name ?? "—";

  return {
    loading,
    loadError,
    cls,
    sessionId,
    cancelled,
    roster,
    table,
    notices,
    refreshNotices,
    refreshLesson,
    fillsAbsent,
    base,
    draft,
    setDraft,
    coaches,
    attr,
    termsCoachId,
    actorId,
    holidayDays,
    kids: currentPicker?.kids ?? [],
    trialKids: currentPicker?.trialKids ?? [],
    pickerPending: canBook && !currentPicker,
    pickerError: currentPicker?.error ?? null,
    retryPicker: () => setPickerTick(t => t + 1),
    reload,
    today,
    markability,
    newRowsAllowed,
    notALesson,
    isFuture,
    enrolledCount,
    guestCount,
    full,
    dirty,
    mainName,
  };
}

export type LessonDetail = ReturnType<typeof useLessonDetail>;
