
import { toSgDate } from "@/lib/lessonDates";
import type { LabelledChild } from "@/lib/childLabels";
import { expectedStudentsOn, studentsEnrolledOn, type EnrolmentSpan } from "@/lib/attendanceCompleteness";
import type { DbStatus, RosterKind } from "./lessonMarking";
import type { ClassInfo, CoachOpt, EligibleKid, Marked, Marks, Notices, RosterRow } from "../types";
import type { ClassReadRow, CoachReadRow, EnrolmentReadRow, GuestReadRow, KidReadRow, NoticeReadRow } from "../dao/lessonDetail.repo";

export function classInfoFrom(c: ClassReadRow): ClassInfo {
  return {
    id: c.id,
    title: c.title,
    day_of_week: c.day_of_week,
    start_time: c.start_time,
    end_time: c.end_time,
    location_name: c.locations?.name ?? "",
    coach_id: c.coach_id,
    category_id: c.category_id,
    colour: c.colour ?? null,
    capacity: c.capacity ?? c.class_categories?.default_capacity ?? null,
    is_active: c.is_active !== false,
    deactivated_at: c.deactivated_at ?? null,
  };
}

export function coachListFrom(rows: CoachReadRow[]): CoachOpt[] {
  return rows
    .map((x) => ({ id: x.id, name: x.profiles?.full_name ?? "Unknown coach", email: x.profiles?.email, disabledOn: x.disabled_at ? toSgDate(x.disabled_at) : undefined }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

type Saver = { status: string; marked_by: string; last_edited_by?: string | null; marker?: { full_name: string } | null; editor?: { full_name: string } | null };

export function lastChangedBy(mark: Saver): { id: string; name: string | null } {
  const edited = mark.status !== "holiday" && mark.last_edited_by;
  return edited ? { id: edited, name: mark.editor?.full_name ?? null } : { id: mark.marked_by, name: mark.marker?.full_name ?? null };
}

export const markedFrom = (mark: Saver & { marked_at: string }): Marked => ({ at: mark.marked_at, by: lastChangedBy(mark).name });

export function buildRoster(input: {
  date: string;
  enrolments: EnrolmentReadRow[];
  trials: GuestReadRow[];
  makeups: GuestReadRow[];
  marks: Map<string, DbStatus>;
  marked?: ReadonlyMap<string, Marked>;
}): RosterRow[] {
  const { date, marks, marked } = input;
  const spans: EnrolmentSpan[] = input.enrolments.map((e) => ({
    studentId: e.student_id,
    from: toSgDate(e.enrolled_at),
    until: e.unenrolled_at ? toSgDate(e.unenrolled_at) : null,
  }));
  const names = new Map<string, string>();
  for (const e of input.enrolments) names.set(e.student_id, e.students?.full_name ?? "Unknown");
  const guests: { id: string; student_id: string; kind: RosterKind; name: string }[] = [
    ...input.trials.map((b) => ({ id: b.id, student_id: b.student_id, kind: "trial" as const, name: b.students?.full_name ?? "Unknown" })),
    ...input.makeups.map((b) => ({ id: b.id, student_id: b.student_id, kind: "makeup" as const, name: b.students?.full_name ?? "Unknown" })),
  ];
  for (const g of guests) names.set(g.student_id, g.name);
  const bookedByDate = new Map<string, string[]>([[date, guests.map((g) => g.student_id)]]);
  const enrolledSet = new Set(studentsEnrolledOn(date, spans));
  const expected = expectedStudentsOn(date, spans, bookedByDate);
  const rows: RosterRow[] = expected.map((id) => {
    const g = guests.find((x) => x.student_id === id);
    return {
      studentId: id,
      name: names.get(id) ?? "Unknown",
      kind: enrolledSet.has(id) ? "enrolled" : g?.kind ?? "trial",
      bookingId: enrolledSet.has(id) ? null : g?.id ?? null,
      expected: true,
      prev: marks.get(id) ?? null,
      marked: marked?.get(id),
    };
  });
  for (const [id, st] of marks) {
    if (!expected.includes(id)) rows.push({ studentId: id, name: names.get(id) ?? "Former student", kind: "enrolled", bookingId: null, expected: false, prev: st, marked: marked?.get(id) });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

export function noticesFrom(rows: NoticeReadRow[]): Notices {
  return new Map(rows.map(({ student_id, id, received_at, source }) => [student_id, { id, received_at, source }]));
}

export function newlyTold(before: Notices, after: Notices): ReadonlySet<string> {
  return new Set([...after].filter(([id, notice]) => before.get(id)?.id !== notice.id).map(([id]) => id));
}

export function startingMarks(roster: readonly RosterRow[], notices: Notices, fillable: boolean): Marks {
  return Object.fromEntries(
    roster.map((r) => [r.studentId, r.prev ?? (fillable && notices.has(r.studentId) ? "absent" : null)])
  );
}

export function eligibleKidsFrom(kidRows: KidReadRow[]): EligibleKid[] {
  return kidRows
    .filter((k) => k.is_active)
    .map((k) => {
      const enrolled = (k.student_class_enrolments ?? [])
        .filter((e) => e.is_active && e.classes)
        .map((e) => e.classes!);
      if (enrolled.length === 0) return null;
      return { id: k.id, full_name: k.full_name, date_of_birth: k.date_of_birth, home_classes: enrolled, home_class_titles: enrolled.map((e) => e.title) };
    })
    .filter(Boolean) as EligibleKid[];
}

export function trialKidsFrom(kidRows: KidReadRow[]): LabelledChild[] {
  return kidRows
    .filter((k) => k.is_active && !(k.student_class_enrolments ?? []).some((e) => e.is_active))
    .map((k) => ({ id: k.id, full_name: k.full_name, date_of_birth: k.date_of_birth }));
}
