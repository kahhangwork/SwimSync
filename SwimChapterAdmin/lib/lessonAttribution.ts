
export type ClassRateRow = {
  class_id: string;
  effective_from: string;
  paid_coach_id: string;
};

export type SubstituteRow = {
  lesson_session_id: string;
  coach_id: string;
};

export type ClassShadowRow = {
  class_id: string;
  coach_id: string;
  effective_from: string;
  effective_to: string | null;
};

export type AbsenceRow = {
  lesson_session_id: string;
  coach_id: string;
};

export type LessonRef = {
  lesson_session_id: string;
  class_id: string;
  session_date: string;
};

export type LessonAttribution = {
  main_coach_id: string | null;
  is_cover: boolean;
  shadow_coach_ids: string[];
};

export function termsCoachOn(
  rates: readonly ClassRateRow[],
  classId: string,
  date: string
): string | null {
  let best: ClassRateRow | null = null;
  for (const r of rates) {
    if (r.class_id !== classId) continue;
    if (r.effective_from > date) continue;
    if (!best || r.effective_from > best.effective_from) best = r;
  }
  return best?.paid_coach_id ?? null;
}

export function resolveShadows(input: {
  lessons: readonly LessonRef[];
  shadows: readonly ClassShadowRow[];
  absences: readonly AbsenceRow[];
}): {
  shadowedByCoach: Map<string, Set<string>>;
  shadowsByLesson: Map<string, string[]>;
} {
  const { lessons, shadows, absences } = input;

  const absent = new Set(
    absences.map((a) => `${a.lesson_session_id}:${a.coach_id}`)
  );

  const shadowedByCoach = new Map<string, Set<string>>();
  const shadowsByLesson = new Map<string, string[]>();

  for (const ls of lessons) {
    for (const s of shadows) {
      if (s.class_id !== ls.class_id) continue;
      const d = ls.session_date;
      if (d < s.effective_from) continue;
      if (s.effective_to && d > s.effective_to) continue;
      if (absent.has(`${ls.lesson_session_id}:${s.coach_id}`)) continue;

      const set = shadowedByCoach.get(s.coach_id) ?? new Set<string>();
      set.add(ls.lesson_session_id);
      shadowedByCoach.set(s.coach_id, set);

      const list = shadowsByLesson.get(ls.lesson_session_id) ?? [];
      if (!list.includes(s.coach_id)) list.push(s.coach_id);
      shadowsByLesson.set(ls.lesson_session_id, list);
    }
  }

  return { shadowedByCoach, shadowsByLesson };
}

export function attributeLessons(input: {
  lessons: readonly LessonRef[];
  substitutes: readonly SubstituteRow[];
  classRates: readonly ClassRateRow[];
  shadows: readonly ClassShadowRow[];
  absences: readonly AbsenceRow[];
}): Map<string, LessonAttribution> {
  const { lessons, substitutes, classRates, shadows, absences } = input;

  const { shadowsByLesson } = resolveShadows({ lessons, shadows, absences });

  const subByLesson = new Map<string, string>();
  for (const s of substitutes) subByLesson.set(s.lesson_session_id, s.coach_id);

  const out = new Map<string, LessonAttribution>();
  for (const lesson of lessons) {
    const termsCoachId = termsCoachOn(
      classRates,
      lesson.class_id,
      lesson.session_date
    );
    const subCoachId = subByLesson.get(lesson.lesson_session_id) ?? null;

    const mainCoachId = subCoachId ?? termsCoachId;
    const isCover = subCoachId != null && subCoachId !== termsCoachId;

    const rawShadows = shadowsByLesson.get(lesson.lesson_session_id) ?? [];
    const shadowIds = [...new Set(rawShadows)].filter(
      (c) => c !== mainCoachId
    );

    out.set(lesson.lesson_session_id, {
      main_coach_id: mainCoachId,
      is_cover: isCover,
      shadow_coach_ids: shadowIds,
    });
  }

  return out;
}
