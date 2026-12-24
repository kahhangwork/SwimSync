
import { BILLABLE } from "../constants.ts";
import {
  APP_TIMEZONE,
  dateInTimeZone,
  earliestEnrolmentDate,
  expectedLessonDates,
} from "../dates.ts";
import { rateOn } from "../rates.ts";
import {
  type EnrolmentSpan,
  expectedStudentsOn,
  studentsEnrolledOn,
} from "../attendanceCompleteness.ts";
import type { Database } from "../../_shared/database.overrides.ts";
import type { BlockingLesson, InvoiceItem } from "../types.ts";
import type { Phase1 } from "./phase1.ts";
import type { UnpricedLesson } from "./unpriced.ts";

export type TallyInput = Phase1 & {
  tenantId: string;
  monthStart: string;
  monthEnd: string;
  todayDate: string;
  log: unknown[];
};

export function tallyClasses(input: TallyInput) {
  const {
    classes,
    makeupRows,
    classRates,
    trialRates,
    sessionsByClass,
    bookingsByClass,
    enrolmentsByClass,
    attendanceBySession,
    parentStudentsByStudent,
    studentNameById,
    chargedMisses,
    tenantId,
    monthStart,
    monthEnd,
    todayDate,
    log,
  } = input;

  const trialRateFor = (categoryId: string, on: string): number | null => {
    const inForce = (trialRates ?? [])
      .filter(
        (r) => r.category_id === categoryId && String(r.effective_from) <= on
      )
      .sort((a, b) => String(b.effective_from).localeCompare(String(a.effective_from)));
    return inForce.length ? Number(inForce[0].rate) : null;
  };

  const parentItems = new Map<string, InvoiceItem[]>();
  const deferredParents = new Set<string>();
  const blocking: BlockingLesson[] = [];
  let classesIncomplete = 0;
  let classesComplete = 0;
  const unclaimedAttendance: { student_id: string; session_date: string }[] = [];
  const unpricedLessons: UnpricedLesson[] = [];

  for (const cls of classes ?? []) {
    const sessions = sessionsByClass.get(cls.id as string) ?? [];

    const sessionIds = (sessions ?? []).map((s) => s.id);
    const sessionDateMap: Record<string, string> = Object.fromEntries(
      (sessions ?? []).map((s) => [s.id, s.session_date])
    );
    const sessionByDate = new Map<string, string>(
      (sessions ?? []).map((s) => [s.session_date as string, s.id as string])
    );

    const cancelledDates = new Set<string>(
      (sessions ?? [])
        .filter((s) => s.cancelled_at !== null && s.cancelled_at !== undefined)
        .map((s) => s.session_date as string)
    );

    const bookings = bookingsByClass.get(cls.id as string) ?? [];

    const bookedByDate = new Map<string, string[]>();
    const bookedCategory = new Map<string, string>();
    for (const b of bookings ?? []) {
      const d = b.session_date as string;
      const list = bookedByDate.get(d) ?? [];
      list.push(b.student_id as string);
      bookedByDate.set(d, list);
      bookedCategory.set(`${b.student_id}:${d}`, b.category_id as string);
    }

    const makeupInfo = new Map<string, { homeClassId: string }>();
    const bookingsByDate = new Map<string, string[]>(
      [...bookedByDate].map(([d, list]) => [d, [...list]])
    );
    for (const m of makeupRows ?? []) {
      if (m.class_id !== cls.id) continue;
      const d = m.session_date as string;
      const list = bookingsByDate.get(d) ?? [];
      list.push(m.student_id as string);
      bookingsByDate.set(d, list);
      makeupInfo.set(`${m.student_id}:${d}`, {
        homeClassId: m.home_class_id as string,
      });
    }

    const enrolments = enrolmentsByClass.get(cls.id as string) ?? [];

    const enrolmentSpans: EnrolmentSpan[] = (enrolments ?? []).map((e) => ({
      studentId: e.student_id as string,
      from: dateInTimeZone(new Date(String(e.enrolled_at)), APP_TIMEZONE),
      until: e.unenrolled_at
        ? dateInTimeZone(new Date(String(e.unenrolled_at)), APP_TIMEZONE)
        : null,
    }));

    const activeStudentIds = (enrolments ?? [])
      .filter((e) => e.is_active)
      .map((e) => e.student_id);

    const earliestEnrolment = earliestEnrolmentDate(
      (enrolments ?? []).map((e) => e.enrolled_at),
      APP_TIMEZONE
    );
    const windowFrom =
      earliestEnrolment && earliestEnrolment > monthStart
        ? earliestEnrolment
        : monthStart;
    const windowTo = todayDate < monthEnd ? todayDate : monthEnd;

    const lastScheduledDate: string | null = cls.is_active
      ? windowTo
      : cls.deactivated_at
      ? dateInTimeZone(new Date(String(cls.deactivated_at)), APP_TIMEZONE)
      : null;

    const expectedTo =
      lastScheduledDate === null || lastScheduledDate < windowFrom
        ? null
        : lastScheduledDate < windowTo
        ? lastScheduledDate
        : windowTo;

    const expectedDates = (enrolmentSpans.length && expectedTo !== null
      ? expectedLessonDates(String(cls.day_of_week), windowFrom, expectedTo)
      : []
    ).filter((d) => !cancelledDates.has(d));

    if (!sessionIds.length && !expectedDates.length && !bookingsByDate.size) {
      continue;
    }

    const attRows = sessionIds.flatMap((id) => attendanceBySession.get(id) ?? []);

    const attendedStudentIds = (attRows ?? []).map((a) => a.student_id);
    const billableStudentIds = [
      ...new Set([...activeStudentIds, ...attendedStudentIds]),
    ];

    if (
      !billableStudentIds.length &&
      !bookingsByDate.size &&
      !expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)
    ) continue;

    const attSet = new Set(
      (attRows ?? []).map((a) => `${a.lesson_session_id}:${a.student_id}`)
    );
    const datesToCheck = [
      ...new Set<string>([
        ...expectedDates,
        ...sessionByDate.keys(),
        ...bookingsByDate.keys(),
      ]),
    ].sort();

    const unmarkedOn = (date: string): string[] => {
      const expected = cancelledDates.has(date)
        ? expectedStudentsOn(date, [], bookingsByDate)
        : expectedStudentsOn(date, enrolmentSpans, bookingsByDate);
      const sessId = sessionByDate.get(date);
      if (!sessId) return expected;
      return expected.filter((s) => !attSet.has(`${sessId}:${s}`));
    };

    const complete = datesToCheck.every((d) => unmarkedOn(d).length === 0);

    const parentStudents = billableStudentIds.flatMap(
      (id) => parentStudentsByStudent.get(id) ?? []
    );

    const activeSet = new Set(activeStudentIds);
    const deferrableParentIds = new Set(
      (parentStudents ?? [])
        .filter((ps) => activeSet.has(ps.student_id))
        .map((ps) => ps.parent_id)
    );

    if (!complete) {
      classesIncomplete++;
      for (const pid of deferrableParentIds) deferredParents.add(pid);
      for (const date of datesToCheck) {
        const unmarked = unmarkedOn(date);
        if (unmarked.length) {
          blocking.push({
            tenant_id: tenantId,
            class_id: cls.id,
            class_title: cls.title,
            session_date: date,
            unmarked_student_count: unmarked.length,
          });
        }
      }
      log.push({
        class_id: cls.id,
        title: cls.title,
        skipped: "incomplete_attendance",
        parents_deferred: deferrableParentIds.size,
      });
      continue;
    }

    classesComplete++;

    const priceFor = (
      status: string,
      studentId: string,
      sessionDate: string,
      c: { id: string; title: string }
    ): { price: number; pricedBy: Pick<UnpricedLesson, "class_id" | "class_title" | "day_of_week" | "start_time" | "coach_name"> | null } => {
      const own = rateOn(classRates ?? [], c.id, sessionDate, c.title);
      const classPrice = {
        price: own.price,
        pricedBy: {
          class_id: c.id, class_title: c.title, day_of_week: cls.day_of_week, start_time: cls.start_time,
          coach_name: cls.coaches?.profiles?.full_name ?? null,
        },
      };
      if (status === "trial_paid") {
        const cat = bookedCategory.get(`${studentId}:${sessionDate}`);
        if (!cat) return classPrice;
        const trialRate = trialRateFor(cat, sessionDate);
        return trialRate === null ? classPrice : { price: trialRate, pricedBy: null };
      }
      const mk = makeupInfo.get(`${studentId}:${sessionDate}`);
      if (
        mk &&
        !studentsEnrolledOn(sessionDate, enrolmentSpans).includes(studentId)
      ) {
        const home = rateOn(
          classRates ?? [],
          mk.homeClassId,
          sessionDate,
          `the make-up guest's home class (booking into ${c.title})`
        );
        const homeClass = (classes ?? []).find((k) => k.id === mk.homeClassId);
        return {
          price: home.price,
          pricedBy: {
            class_id: mk.homeClassId,
            class_title: homeClass?.title ?? `the home class of a make-up in ${c.title}`,
            day_of_week: homeClass?.day_of_week ?? null,
            start_time: homeClass?.start_time ?? null,
            coach_name: homeClass?.coaches?.profiles?.full_name ?? null,
          },
        };
      }
      return classPrice;
    };

    const attByKey: Record<string, Database["public"]["Enums"]["attendance_status"]> = Object.fromEntries(
      (attRows ?? []).map((a) => [
        `${a.lesson_session_id}:${a.student_id}`,
        a.status,
      ])
    );

    for (const ps of parentStudents ?? []) {
      for (const sessId of sessionIds) {
        const status = attByKey[`${sessId}:${ps.student_id}`];
        const missed = status === "absent" && chargedMisses.has(`${sessId}:${ps.student_id}`);
        if (status && (BILLABLE.has(status) || missed)) {
          let items = parentItems.get(ps.parent_id);
          if (!items) {
            items = [];
            parentItems.set(ps.parent_id, items);
          }
          const sessionDate = sessionDateMap[sessId];
          const mk = makeupInfo.get(`${ps.student_id}:${sessionDate}`);
          const isGuest =
            !!mk &&
            !studentsEnrolledOn(sessionDate, enrolmentSpans).includes(
              ps.student_id
            );
          const { price, pricedBy } = priceFor(status, ps.student_id, sessionDate, cls);
          if (price === 0 && pricedBy) {
            unpricedLessons.push({
              ...pricedBy,
              lesson_session_id: sessId,
              student_id: ps.student_id,
              session_date: sessionDate,
            });
          }
          items.push({
            student_id: ps.student_id,
            lesson_session_id: sessId,
            attendance_status: status,
            amount: price,
            class_title: isGuest ? `${cls.title} (make-up)` : cls.title,
            session_date: sessionDate,
            student_name: studentNameById.get(ps.student_id) ?? null,
            price_class_id: pricedBy?.class_id ?? null,
          });
        }
      }
    }

    const claimedStudentIds = new Set(
      (parentStudents ?? []).map((ps) => ps.student_id as string)
    );
    for (const a of attRows ?? []) {
      if (!BILLABLE.has(a.status)) continue;
      if (claimedStudentIds.has(a.student_id)) continue;
      unclaimedAttendance.push({
        student_id: a.student_id,
        session_date: sessionDateMap[a.lesson_session_id],
      });
    }
  }

  return {
    parentItems,
    deferredParents,
    blocking,
    classesIncomplete,
    classesComplete,
    unclaimedAttendance,
    unpricedLessons,
  };
}
