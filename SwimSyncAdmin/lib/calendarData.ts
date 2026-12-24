
import { personLabels } from "./personLabels";
import { readTableRows } from "./readTableRows";
import { supabase } from "./supabase";
import {
  chunk,
  type BuildInput,
  type CalendarAttendance,
  type CalendarClass,
  type DateRange,
} from "./calendarLessons";
import type { SubstituteRow } from "./lessonAttribution";
import type { DayOfWeek } from "./lessonDates";

export type CalendarData = Omit<BuildInput, "range" | "today" | "nowMinutes"> & {
  coachOptions: { id: string; name: string }[];
};

export type CalendarLoad =
  | { ok: true; data: CalendarData }
  | { ok: false; error: string };

const ROW_LIMIT = 1000;

function loadNotices(range: DateRange) {
  return readTableRows((from, to) => supabase
    .from("absence_notices")
    .select("id, student_id, class_id, session_date, received_at", { count: "exact" })
    .gte("session_date", range.from).lte("session_date", range.to).is("withdrawn_at", null)
    .order("id").range(from, to), (row) => row.id)
    .then((data) => ({ data, error: null }), (error: Error) => ({ data: null, error }));
}

export async function loadCalendarData(range: DateRange): Promise<CalendarLoad> {
  const [classesRes, coachesRes, ratesRes, sessionsRes, enrolRes, trialsRes, makeupsRes, shadowsRes, holidaysRes, noticesRes] =
    await Promise.all([
      supabase
        .from("classes")
        .select(
          "id, title, day_of_week, start_time, end_time, location_id, locations(name), coach_id, colour, capacity, is_active, deactivated_at, class_categories(default_capacity)"
        ),
      supabase.from("coaches").select("id, profiles(full_name, email)"),
      supabase.rpc("class_coach_terms", { p_class_ids: null }),
      supabase
        .from("lesson_sessions")
        .select("id, class_id, session_date, off_schedule_reason, cancelled_at, cancellation_reason")
        .gte("session_date", range.from)
        .lte("session_date", range.to),
      supabase
        .from("student_class_enrolments")
        .select("student_id, class_id, enrolled_at, unenrolled_at, students(full_name)"),
      supabase
        .from("trial_bookings")
        .select("student_id, class_id, session_date, cancelled_at, students(full_name)")
        .gte("session_date", range.from)
        .lte("session_date", range.to)
        .is("cancelled_at", null),
      supabase
        .from("makeup_bookings")
        .select("student_id, class_id, session_date, cancelled_at, students(full_name)")
        .gte("session_date", range.from)
        .lte("session_date", range.to)
        .is("cancelled_at", null),
      supabase
        .from("class_shadow_coaches")
        .select("class_id, coach_id, effective_from, effective_to"),
      supabase
        .from("tenant_public_holidays")
        .select("holiday_date, name")
        .gte("holiday_date", range.from)
        .lte("holiday_date", range.to),
      loadNotices(range),
    ]);

  const firstErr =
    classesRes.error ?? coachesRes.error ?? ratesRes.error ?? sessionsRes.error ??
    enrolRes.error ?? trialsRes.error ?? makeupsRes.error ?? shadowsRes.error ?? holidaysRes.error ?? noticesRes.error;
  if (firstErr) return { ok: false, error: firstErr.message };

  const sessions = (sessionsRes.data ?? []) as BuildInput["sessions"];
  if (sessions.length >= ROW_LIMIT || (enrolRes.data ?? []).length >= ROW_LIMIT) {
    return {
      ok: false,
      error:
        "Too many records to show reliably (1000+ lessons in this range, or 1000+ enrolments) — narrow the range.",
    };
  }

  const sessionIds = sessions.map((s) => s.id);
  const attendance: CalendarAttendance[] = [];
  const substitutes: SubstituteRow[] = [];
  const replies = await Promise.all(chunk(sessionIds, 40).map((ids) => Promise.all([
    supabase.from("attendance").select("lesson_session_id, student_id, status").in("lesson_session_id", ids),
    supabase.from("session_coaches").select("lesson_session_id, coach_id").in("lesson_session_id", ids),
  ])));
  for (const [attRes, subRes] of replies) {
    if (attRes.error) return { ok: false, error: attRes.error.message };
    if (subRes.error) return { ok: false, error: subRes.error.message };
    if ((attRes.data ?? []).length >= ROW_LIMIT) {
      return { ok: false, error: "Too many attendance marks to show reliably — narrow the range." };
    }
    attendance.push(...((attRes.data ?? []) as CalendarAttendance[]));
    substitutes.push(...((subRes.data ?? []) as SubstituteRow[]));
  }

  const shadows = (shadowsRes.data ?? []) as BuildInput["shadows"];
  let absences: BuildInput["absences"] = [];
  const shadowCoachIds = [...new Set(shadows.map((s) => s.coach_id))];
  if (shadowCoachIds.length > 0) {
    const { data, error } = await supabase
      .from("session_coach_absences")
      .select("lesson_session_id, coach_id")
      .in("coach_id", shadowCoachIds);
    if (error) return { ok: false, error: error.message };
    absences = (data ?? []) as BuildInput["absences"];
  }

  const classes: CalendarClass[] = (classesRes.data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    day_of_week: c.day_of_week as DayOfWeek,
    start_time: c.start_time,
    end_time: c.end_time,
    location_name: c.locations?.name ?? "",
    coach_id: c.coach_id,
    colour: c.colour ?? null,
    capacity: c.capacity ?? null,
    category_default_capacity: c.class_categories?.default_capacity ?? null,
    is_active: c.is_active !== false,
    deactivated_at: c.deactivated_at ?? null,
  }));

  const coaches = (coachesRes.data ?? [])
    .map((c) => ({ id: c.id as string, name: (c.profiles?.full_name as string) ?? "Unknown coach", email: c.profiles?.email }));
  const coachNames = new Map(coaches.map((c) => [c.id, c.name]));
  const coachOptions = [...personLabels(coaches)]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const enrolments: BuildInput["enrolments"] = (enrolRes.data ?? []).map((e) => ({
    student_id: e.student_id,
    class_id: e.class_id,
    enrolled_at: e.enrolled_at,
    unenrolled_at: e.unenrolled_at ?? null,
    full_name: e.students?.full_name ?? "Unknown",
  }));

  const bookings: BuildInput["bookings"] = [
    ...(trialsRes.data ?? []).map((b) => ({
      kind: "trial" as const,
      student_id: b.student_id,
      class_id: b.class_id,
      session_date: b.session_date,
      cancelled_at: b.cancelled_at ?? null,
      full_name: b.students?.full_name ?? "Unknown",
    })),
    ...(makeupsRes.data ?? []).map((b) => ({
      kind: "makeup" as const,
      student_id: b.student_id,
      class_id: b.class_id,
      session_date: b.session_date,
      cancelled_at: b.cancelled_at ?? null,
      full_name: b.students?.full_name ?? "Unknown",
    })),
  ];

  return {
    ok: true,
    data: {
      classes,
      sessions,
      enrolments,
      bookings,
      attendance,
      notices: noticesRes.data ?? [],
      substitutes,
      classRates: (ratesRes.data ?? []) as BuildInput["classRates"],
      shadows,
      absences,
      coachNames,
      holidays: (holidaysRes.data ?? []) as BuildInput["holidays"],
      coachOptions,
    },
  };
}
