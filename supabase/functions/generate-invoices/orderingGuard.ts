
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";
import {
  APP_TIMEZONE,
  dateInTimeZone,
  earliestEnrolmentDate,
  expectedLessonDates,
  previousBillingMonth,
} from "./dates.ts";
import {
  type EnrolmentSpan,
  expectedStudentsOn,
  studentsEnrolledOn,
} from "./attendanceCompleteness.ts";
import { BILLABLE } from "./constants.ts";
import * as repo from "./dao/orderingGuard.repo.ts";

export class ChargesUnreadable extends Error {}

function firstOfMonth(month: string): string {
  return `${month}-01`;
}

function lastOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const day = new Date(y, m, 0).getDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

function addMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

function monthsInclusive(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addMonth(cur);
    if (out.length > 600) break;
  }
  return out;
}

export function computeMarkableFloor(
  now: Date,
  sealedMonths: readonly string[],
  createdAtSg: string
): string {
  const calendarFloor = firstOfMonth(previousBillingMonth(now));
  let second: string;
  if (sealedMonths.length > 0) {
    const maxSeal = [...sealedMonths].sort().at(-1) as string;
    second = firstOfMonth(addMonth(maxSeal));
  } else {
    second = createdAtSg;
  }
  return calendarFloor < second ? calendarFloor : second;
}

async function monthHasUnbilledLessons(
  supabase: SupabaseClient<Database>,
  classes: ReadonlyArray<{
    id: string;
    day_of_week: string;
    is_active: boolean;
    deactivated_at: string | null;
  }>,
  enrolmentsByClass: ReadonlyMap<string, EnrolmentSpan[]>,
  activeByClass: ReadonlyMap<string, Set<string>>,
  earliestEnrolmentByClass: ReadonlyMap<string, string | undefined>,
  month: string,
  todayDate: string,
  floor: string
): Promise<boolean> {
  const monthStart = firstOfMonth(month);
  const monthEnd = lastOfMonth(month);

  for (const cls of classes) {
    const { data: sessions, error: sErr } = await repo.readGuardSessions(supabase, cls, monthStart, monthEnd);
    if (sErr) throw new Error(sErr.message);

    const sessionIds = (sessions ?? []).map((s) => s.id as string);
    const sessionByDate = new Map<string, string>(
      (sessions ?? []).map((s) => [s.session_date as string, s.id as string])
    );
    const cancelledDates = new Set<string>(
      (sessions ?? [])
        .filter((s) => s.cancelled_at !== null && s.cancelled_at !== undefined)
        .map((s) => s.session_date as string)
    );

    const { data: trialRows, error: tErr } = await repo.readGuardTrials(supabase, cls, monthStart, monthEnd);
    if (tErr) throw new Error(tErr.message);

    const { data: makeupRows, error: mErr } = await repo.readGuardMakeups(supabase, cls, monthStart, monthEnd);
    if (mErr) throw new Error(mErr.message);

    const bookingsByDate = new Map<string, string[]>();
    for (const b of [...(trialRows ?? []), ...(makeupRows ?? [])]) {
      const d = b.session_date as string;
      const list = bookingsByDate.get(d) ?? [];
      list.push(b.student_id as string);
      bookingsByDate.set(d, list);
    }

    const enrolmentSpans = enrolmentsByClass.get(cls.id) ?? [];
    const activeStudentIds = activeByClass.get(cls.id) ?? new Set<string>();
    const earliestEnrolment = earliestEnrolmentByClass.get(cls.id);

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
    const expectedDates = (
      enrolmentSpans.length && expectedTo !== null
        ? expectedLessonDates(String(cls.day_of_week), windowFrom, expectedTo)
        : []
    ).filter((d) => !cancelledDates.has(d));

    if (!sessionIds.length && !expectedDates.length && !bookingsByDate.size) {
      continue;
    }

    const { data: attRows, error: aErr } = sessionIds.length
      ? await repo.readGuardAttendance(supabase, sessionIds)
      : {
          data: [] as {
            lesson_session_id: string;
            student_id: string;
            status: string;
          }[],
          error: null,
        };
    if (aErr) throw new Error(aErr.message);

    const attendedStudentIds = (attRows ?? []).map((a) => a.student_id as string);
    const billableStudentIds = [
      ...new Set([...activeStudentIds, ...attendedStudentIds]),
    ];

    if (
      !billableStudentIds.length &&
      !bookingsByDate.size &&
      !expectedDates.some((d) => studentsEnrolledOn(d, enrolmentSpans).length > 0)
    ) continue;

    const billableRows = (attRows ?? []).filter((a) => BILLABLE.has(a.status as string));
    if (billableRows.length) {
      const { data: drawnRows, error: dErr } = await repo.readGuardDrawn(supabase, sessionIds);
      if (dErr || !drawnRows) throw new Error(dErr?.message ?? "package draws unreadable");
      const drawn = new Set(drawnRows.map((r) => `${r.lesson_session_id}:${r.student_id}`));
      if (billableRows.some((a) => !drawn.has(`${a.lesson_session_id}:${a.student_id}`))) {
        return true;
      }
    }

    if ((attRows ?? []).some((a) => a.status === "absent")) {
      const { data: misses, error: cErr } = await repo.readGuardChargedMisses(supabase, sessionIds);
      if (cErr || !misses) {
        console.error(`[ordering-guard] missed lesson charges unreadable for ${month}: ${cErr?.message ?? "no answer"}`);
        throw new ChargesUnreadable(`Could not check ${month} for missed lesson charges, so no invoices were made. Try again.`);
      }
      if (misses.length) return true;
    }

    const attSet = new Set(
      (attRows ?? []).map((a) => `${a.lesson_session_id}:${a.student_id}`)
    );
    const datesToCheck = [
      ...new Set<string>([
        ...expectedDates,
        ...sessionByDate.keys(),
        ...bookingsByDate.keys(),
      ]),
    ];
    for (const date of datesToCheck) {
      if (date < floor) continue;
      const expected = cancelledDates.has(date)
        ? expectedStudentsOn(date, [], bookingsByDate)
        : expectedStudentsOn(date, enrolmentSpans, bookingsByDate);
      if (!expected.length) continue;
      const sessId = sessionByDate.get(date);
      const unmarked = sessId
        ? expected.filter((s) => !attSet.has(`${sessId}:${s}`))
        : expected;
      if (unmarked.length) return true;
    }
  }

  return false;
}

export async function earliestBlockingEarlierMonth(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  billingMonth: string,
  now: Date
): Promise<string | null> {
  try {
    const todayDate = dateInTimeZone(now, APP_TIMEZONE);

    const { data: sealedRows, error: bpErr } = await repo.readSealedMonths(supabase, tenantId);
    if (bpErr) throw new Error(bpErr.message);
    const sealed = new Set((sealedRows ?? []).map((r) => r.billing_month as string));

    const { data: tenantRow, error: tErr } = await repo.readTenantCreatedAt(supabase, tenantId);
    if (tErr) throw new Error(tErr.message);
    if (!tenantRow?.created_at) return null;
    const createdAtSg = dateInTimeZone(
      new Date(String(tenantRow.created_at)),
      APP_TIMEZONE
    );

    const floor = computeMarkableFloor(now, [...sealed], createdAtSg);

    const { data: classes, error: cErr } = await repo.readGuardClasses(supabase, tenantId);
    if (cErr) throw new Error(cErr.message);
    if (!classes || !classes.length) return null;
    const classIds = classes.map((c) => c.id as string);

    const { data: firstSession, error: fsErr } = await repo.readFirstSession(supabase, classIds);
    if (fsErr) throw new Error(fsErr.message);
    const floorMonth = floor.slice(0, 7);
    const earliestSessionMonth = firstSession?.session_date
      ? String(firstSession.session_date).slice(0, 7)
      : null;
    const lowerMonth =
      earliestSessionMonth && earliestSessionMonth < floorMonth
        ? earliestSessionMonth
        : floorMonth;
    const upperMonth = previousBillingMonthOf(billingMonth);
    const candidates = monthsInclusive(lowerMonth, upperMonth).filter(
      (m) => !sealed.has(m)
    );
    if (!candidates.length) return null;

    const { data: enrolments, error: eErr } = await repo.readGuardEnrolments(supabase, classIds);
    if (eErr) throw new Error(eErr.message);

    const enrolmentsByClass = new Map<string, EnrolmentSpan[]>();
    const activeByClass = new Map<string, Set<string>>();
    const earliestEnrolmentByClass = new Map<string, string | undefined>();
    for (const e of enrolments ?? []) {
      const cid = e.class_id as string;
      const from = dateInTimeZone(new Date(String(e.enrolled_at)), APP_TIMEZONE);
      const span: EnrolmentSpan = {
        studentId: e.student_id as string,
        from,
        until: e.unenrolled_at
          ? dateInTimeZone(new Date(String(e.unenrolled_at)), APP_TIMEZONE)
          : null,
      };
      const list = enrolmentsByClass.get(cid) ?? [];
      list.push(span);
      enrolmentsByClass.set(cid, list);
      if (e.is_active) {
        const set = activeByClass.get(cid) ?? new Set<string>();
        set.add(e.student_id as string);
        activeByClass.set(cid, set);
      }
      const sgFrom = earliestEnrolmentDate([e.enrolled_at], APP_TIMEZONE)!;
      const prev = earliestEnrolmentByClass.get(cid);
      if (prev === undefined || sgFrom < prev) {
        earliestEnrolmentByClass.set(cid, sgFrom);
      }
    }

    const typedClasses = classes.map((c) => ({
      id: c.id as string,
      day_of_week: c.day_of_week as string,
      is_active: c.is_active as boolean,
      deactivated_at: (c.deactivated_at as string | null) ?? null,
    }));

    for (const month of candidates) {
      const blocks = await monthHasUnbilledLessons(
        supabase,
        typedClasses,
        enrolmentsByClass,
        activeByClass,
        earliestEnrolmentByClass,
        month,
        todayDate,
        floor
      );
      if (blocks) return month;
    }
    return null;
  } catch (err) {
    if (err instanceof ChargesUnreadable) throw err;
    console.error(
      `[ordering-guard] tenant ${tenantId} billing ${billingMonth}: ` +
        `predicate error, failing skippable — ${String(err)}`
    );
    return null;
  }
}

function previousBillingMonthOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return `${py}-${String(pm).padStart(2, "0")}`;
}
