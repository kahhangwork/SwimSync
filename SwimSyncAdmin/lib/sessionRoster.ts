
import {
  dayOfWeekOf,
  expectedLessonDates,
  monthBounds,
  type DayOfWeek,
} from "./lessonDates";

export type SessionCoachRow = {
  id: string;
  lesson_session_id: string;
  coach_id: string;
};

export type LessonSessionRow = {
  id: string;
  session_date: string;
};

export type RosterMain = {
  coach_id: string;
  name: string;
  assigned: boolean;
  is_cover: boolean;
  row_id: string | null;
};

export type ClassCoach = { id: string; name: string };

export type LessonRoster = {
  session_date: string;
  session_id: string | null;
  class_coach: ClassCoach;
  main: RosterMain;
  off_pattern: boolean;
};

export function lessonDatesInMonth(
  dayOfWeek: DayOfWeek,
  month: string,
  existingDates: readonly string[]
): string[] {
  const { start, end } = monthBounds(month);
  if (!start || !end) return [];

  const dates = new Set(expectedLessonDates(dayOfWeek, start, end));
  for (const d of existingDates) {
    if (d >= start && d <= end) dates.add(d);
  }

  return [...dates].sort();
}

export function buildLessonRosters(input: {
  dates: readonly string[];
  dayOfWeek: DayOfWeek;
  sessions: readonly LessonSessionRow[];
  rosterRows: readonly SessionCoachRow[];
  coachNames: ReadonlyMap<string, string>;
  classCoachOn: (date: string) => ClassCoach;
}): LessonRoster[] {
  const {
    dates,
    dayOfWeek,
    sessions,
    rosterRows,
    coachNames,
    classCoachOn,
  } = input;

  const sessionByDate = new Map(sessions.map((s) => [s.session_date, s.id]));

  const rosterBySession = new Map<string, SessionCoachRow[]>();
  for (const r of rosterRows) {
    const list = rosterBySession.get(r.lesson_session_id);
    if (list) list.push(r);
    else rosterBySession.set(r.lesson_session_id, [r]);
  }

  return dates.map((session_date) => {
    const session_id = sessionByDate.get(session_date) ?? null;
    const rows = session_id ? rosterBySession.get(session_id) ?? [] : [];

    const mainRow = rows[0] ?? null;
    const class_coach = classCoachOn(session_date);

    const main: RosterMain = mainRow
      ? {
          coach_id: mainRow.coach_id,
          name: coachNames.get(mainRow.coach_id) ?? "Unknown coach",
          assigned: true,
          is_cover: mainRow.coach_id !== class_coach.id,
          row_id: mainRow.id,
        }
      : {
          coach_id: class_coach.id,
          name: class_coach.name,
          assigned: false,
          is_cover: false,
          row_id: null,
        };

    return {
      session_date,
      session_id,
      class_coach,
      main,
      off_pattern: dayOfWeekOf(session_date) !== dayOfWeek,
    };
  });
}


export function assignableClassShadows(
  classCoachId: string,
  activeShadowCoachIds: readonly string[],
  coaches: readonly { id: string; name: string }[]
): { id: string; name: string }[] {
  const taken = new Set<string>([classCoachId, ...activeShadowCoachIds]);
  return coaches.filter((c) => !taken.has(c.id));
}

export function activeCoachesOn<T extends { disabledOn?: string }>(coaches: readonly T[], date: string): T[] {
  return coaches.filter((c) => !c.disabledOn || date <= c.disabledOn);
}
