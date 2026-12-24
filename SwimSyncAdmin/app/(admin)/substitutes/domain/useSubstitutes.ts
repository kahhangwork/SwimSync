import { useEffect, useMemo, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { termsCoachOn } from "@/lib/lessonAttribution";
import { todayInSg, formatSgDate, monthBounds } from "@/lib/lessonDates";
import {
  lessonDatesInMonth,
  buildLessonRosters,
  type LessonRoster,
  type LessonSessionRow,
  type SessionCoachRow,
} from "@/lib/sessionRoster";
import {
  assignSessionCoach,
  loadCoachTerms,
  loadMonthSessions,
  loadPickerData,
  loadSessionCoaches,
  removeSessionCoach,
} from "../dao/substitutes.repo";
import type { CoveredLesson } from "./coveredLessons";
import { useCoveredLessons } from "./useCoveredLessons";
import { mapClasses, mapCoaches, substituteChoices, type ClassRow, type Coach } from "./substituteRows";

export type Picking = { date: string } | null;

export function useSubstitutes() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [classId, setClassId] = useState("");
  const [month, setMonth] = useState(() => todayInSg().slice(0, 7));

  const [lessons, setLessons] = useState<LessonRoster[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickersLoaded, setPickersLoaded] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [picking, setPicking] = useState<Picking>(null);
  const [pickedCoach, setPickedCoach] = useState("");

  const classOptions = useMemo(() => substituteChoices(classes), [classes]);
  const selected = classes.find((c) => c.id === classId) ?? null;
  const firstClassId = classOptions.find((o) => !o.ambiguous && classes.some((c) => c.id === o.id && c.is_active))?.id;
  const covered = useCoveredLessons(!selected, month, coaches);

  const loadPickers = useGuardedLoad(async (isStale) => {
    setPickersLoaded(false);
    const { classRows, coachRows, error } = await loadPickerData();
    if (isStale()) return;
    setPickerError(error);
    if (!error) {
      setClasses(mapClasses(classRows));
      setCoaches(mapCoaches(coachRows));
    }
    setPickersLoaded(true);
  });

  useEffect(() => {
    if (!classId) void loadPickers();
  }, [classId, month, loadPickers]);

  async function loadLessons(cls: ClassRow, forMonth: string, isStale: () => boolean) {
    const { start, end } = monthBounds(forMonth);
    if (!start || !end) {
      setLessons([]);
      return;
    }

    const [{ data: sessionData, error: sessionErr }, terms] = await Promise.all([
      loadMonthSessions(cls.id, start, end),
      loadCoachTerms(cls.id),
    ]);
    if (isStale()) return;
    if (sessionErr || terms.error) {
      setLoadError(sessionErr ?? terms.error);
      setLessons([]);
      return;
    }

    const sessions: LessonSessionRow[] = (sessionData ?? []).map((s) => ({
      id: s.id,
      session_date: s.session_date,
    }));

    let rosterRows: SessionCoachRow[] = [];
    if (sessions.length > 0) {
      const { data: rosterData, error: rosterErr } = await loadSessionCoaches(
        sessions.map((s) => s.id)
      );
      if (isStale()) return;
      if (rosterErr) {
        setLoadError(rosterErr);
        setLessons([]);
        return;
      }
      rosterRows = rosterData ?? [];
    }

    const coachNames = new Map(coaches.map((c) => [c.id, c.name]));
    setLoadError(null);
    setLessons(
      buildLessonRosters({
        dates: lessonDatesInMonth(cls.day_of_week, forMonth, sessions.map((s) => s.session_date)),
        dayOfWeek: cls.day_of_week,
        sessions,
        rosterRows,
        coachNames,
        classCoachOn: (date) => {
          const id = termsCoachOn(terms.data ?? [], cls.id, date) ?? cls.coach_id;
          return { id, name: id === cls.coach_id ? cls.coach_name : coachNames.get(id) ?? "Unknown coach" };
        },
      })
    );
  }

  const reload = useGuardedLoad(async (isStale) => {
    if (!selected || !month) {
      setLessons([]);
      if (!selected) setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      await loadLessons(selected, month, isStale);
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => {
    void reload();
  }, [classId, month, coaches.length]);

  async function handleAssign(date: string) {
    if (!selected || !pickedCoach) {
      setMessage("Choose a coach first.");
      return;
    }

    setBusy(true);
    setMessage(null);

    const error = await assignSessionCoach(selected.id, date, pickedCoach);
    if (error) {
      setBusy(false);
      setMessage(`Could not assign: ${error}`);
      return;
    }

    const who = coaches.find((c) => c.id === pickedCoach)?.name ?? "That coach";
    const before = lessons.find((l) => l.session_date === date);
    setPicking(null);
    setPickedCoach("");
    await Promise.all([reload(), covered.reload()]);
    setBusy(false);
    const same = before?.main.coach_id === pickedCoach;
    const moved = !same && before?.class_coach.id === selected.coach_id;
    setMessage(
      `${who} is ${same ? "still" : "now"} teaching ${formatSgDate(date)}.` +
        (moved ? ` This lesson has moved onto their marking list and off ${before.main.name}'s.` : "")
    );
  }

  async function handleRemove(rowId: string, what: string) {
    setBusy(true);
    setMessage(null);
    const error = await removeSessionCoach(rowId);
    if (error) {
      setBusy(false);
      setMessage(`Could not remove: ${error}`);
      return;
    }
    await Promise.all([reload(), covered.reload()]);
    setBusy(false);
    setMessage(what);
  }

  function openPicker(date: string) {
    setPicking({ date });
    setPickedCoach("");
    setMessage(null);
  }

  function selectClass(id: string) {
    setClassId(id);
    setPicking(null);
    setMessage(null);
  }

  const coveredLessons = useMemo(() => {
    const labels = new Map(classOptions.map((o) => [o.id, o.label]));
    return covered.lessons.map((l) => ({ ...l, class_title: labels.get(l.class_id) ?? l.class_title }));
  }, [covered.lessons, classOptions]);

  function canOpen(lesson: CoveredLesson) {
    return classOptions.some((o) => o.id === lesson.class_id && !o.ambiguous);
  }

  function openLesson(lesson: CoveredLesson) {
    setClassId(lesson.class_id);
    openPicker(lesson.session_date);
  }

  function selectMonth(m: string) {
    setMonth(m);
    setPicking(null);
    setMessage(null);
  }

  return {
    classOptions,
    coaches,
    classId,
    month,
    lessons,
    loading,
    loadError,
    pickerError,
    message,
    busy,
    picking,
    pickedCoach,
    selected,
    covered: { ...covered, lessons: coveredLessons, loading: covered.loading || !pickersLoaded },
    assignFirst: firstClassId ? () => selectClass(firstClassId) : null,
    canOpen,
    openLesson,
    setPickedCoach,
    setPicking,
    selectClass,
    selectMonth,
    openPicker,
    handleAssign,
    handleRemove,
  };
}

export type SubstitutesState = ReturnType<typeof useSubstitutes>;
