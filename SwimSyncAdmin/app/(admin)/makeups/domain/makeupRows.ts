import { childLabels } from "@/lib/childLabels";
import { expectedLessonDates, formatSgDate } from "@/lib/lessonDates";
import type { Booking, ClassRow, EligibleKid, LivePackage } from "../types";
import type {
  AttendanceSelectRow,
  BookingSelectRow,
  OffScheduleRow,
  ParentLinkRow,
  StudentSelectRow,
} from "../dao/makeups.repo";
import type { LiveBalanceRow } from "../dao/makeups.rpc";

export function toExtraMap(extras: OffScheduleRow[] | null): Map<string, string[]> {
  const extraMap = new Map<string, string[]>();
  for (const e of extras ?? []) {
    const list = extraMap.get(e.class_id as string) ?? [];
    list.push(e.session_date as string);
    extraMap.set(e.class_id as string, list);
  }
  return extraMap;
}

export function toBookings(books: BookingSelectRow[] | null, att: AttendanceSelectRow[] | null): Booking[] {
  const markedKeys = new Set(
    (att ?? []).map(
      (a) => `${a.student_id}:${a.lesson_sessions?.session_date}`
    )
  );

  return (books ?? []).map((b) => ({
    id: b.id,
    session_date: b.session_date,
    student_id: b.student_id ?? "",
    student_name: b.students?.full_name ?? "—",
    date_of_birth: b.students?.date_of_birth,
    class_id: b.class_id ?? "",
    class_title: b.classes?.title ?? "—",
    class_colour: b.classes?.colour,
    marked: markedKeys.has(`${b.student_id}:${b.session_date}`),
  }));
}

export function toEligible(kids: StudentSelectRow[] | null): EligibleKid[] {
  const names = childLabels(kids ?? []);
  return (kids ?? [])
    .filter((k) => k.is_active)
    .map((k) => {
      const enrolled = (k.student_class_enrolments ?? [])
        .filter((e) => e.is_active && e.classes)
        .map((e) => ({
          id: e.classes!.id,
          title: e.classes!.title,
          category_id: e.classes!.category_id,
          day_of_week: e.classes!.day_of_week,
          start_time: e.classes!.start_time,
        }));
      if (enrolled.length === 0) return null;
      return {
        id: k.id,
        full_name: names.get(k.id) ?? k.full_name,
        home_classes: enrolled,
      };
    })
    .filter(Boolean) as EligibleKid[];
}

export function toParentsOf(data: ParentLinkRow[] | null): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const r of data ?? []) {
    const list = m.get(r.student_id as string) ?? [];
    list.push(r.parent_id as string);
    m.set(r.student_id as string, list);
  }
  return m;
}

export function toLivePackages(
  data: LiveBalanceRow[] | null,
  today2: string,
  terms: Map<string, { student_id: string | null; start_date: string | null }>
): LivePackage[] {
  return (data ?? [])
    .filter((p) => p.expires_on === null ? Number(p.live_lessons_remaining) > 0 : p.expires_on >= today2)
    .map((p) => {
      const term = terms.get(p.parent_package_id);
      if (!term?.start_date) throw new Error("Incomplete package terms.");
      return {
        parent_id: p.parent_id,
        student_id: term.student_id,
        category_id: p.category_id ?? null,
        start_date: term.start_date,
        expires_on: p.expires_on,
        live_lessons_remaining: Number(p.live_lessons_remaining ?? 0),
      };
    });
}

export function homeClassOf(kid: EligibleKid | undefined, bookHome: string) {
  return (
    kid?.home_classes.find((c) => c.id === bookHome) ??
    (kid?.home_classes.length === 1 ? kid.home_classes[0] : undefined)
  );
}

export function hostChoicesFor(
  kid: EligibleKid | undefined,
  homeClass: EligibleKid["home_classes"][number] | undefined,
  classes: ClassRow[]
): ClassRow[] {
  if (!kid || !homeClass) return [];
  const ownIds = new Set(kid.home_classes.map((c) => c.id));
  return classes.filter(
    (c) => c.category_id === homeClass.category_id && !ownIds.has(c.id)
  );
}

export function datesForClass(
  classes: ClassRow[],
  extraDates: Map<string, string[]>,
  classId: string,
  today: string
): string[] {
  const c = classes.find((x) => x.id === classId);
  if (!c) return [];
  const shift = (days: number): string => {
    const [y, m, d] = today.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + days));
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  };
  const pattern = expectedLessonDates(c.day_of_week, shift(-21), shift(70));
  const extras = extraDates.get(classId) ?? [];
  return [...new Set([...pattern, ...extras])].sort();
}

export function expiryWarningFor(
  kid: EligibleKid | undefined,
  bookDate: string,
  parentsOf: Map<string, string[]>,
  livePackages: LivePackage[],
  homeClass: EligibleKid["home_classes"][number] | undefined
): string | null {
  if (!kid || !bookDate) return null;
  const parentIds = new Set(parentsOf.get(kid.id) ?? []);
  if (parentIds.size === 0) return null;
  const familyPkgs = livePackages.filter(
    (p) =>
      parentIds.has(p.parent_id) &&
      p.start_date <= bookDate &&
      (p.student_id === null || p.student_id === kid.id) &&
      (p.category_id === null || p.category_id === homeClass?.category_id)
  );
  if (familyPkgs.length === 0) return null;
  const ends = familyPkgs.flatMap((p) => p.expires_on ?? []);
  if (ends.length < familyPkgs.length || ends.some((end) => end >= bookDate)) return null;
  const latest = ends.sort().at(-1)!;
  return `The family's package expires ${formatSgDate(latest)} — this lesson is after that, so it will bill at the class rate instead.`;
}
