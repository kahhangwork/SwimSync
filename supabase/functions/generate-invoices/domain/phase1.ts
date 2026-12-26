
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import { ChargesUnreadable } from "../orderingGuard.ts";
import { readLessonDecisions } from "./decisions.ts";
import { groupBy } from "./groupBy.ts";

export type Phase1 = Awaited<ReturnType<typeof readPhase1>>;

export async function readPhase1(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  monthStart: string,
  monthEnd: string
) {
  try {
    return await readMonth(supabase, tenantId, monthStart, monthEnd);
  } catch (err) {
    console.error(`[phase1] lesson charges unreadable for tenant ${tenantId}: ${String(err)}`);
    throw new ChargesUnreadable(`Could not check ${monthStart.slice(0, 7)} for lesson charges, so no invoices were made. Try again.`);
  }
}

async function readMonth(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  monthStart: string,
  monthEnd: string
) {
  const { data: classes, error: clsErr } = await repo.readClasses(supabase, tenantId);

  if (clsErr) throw new Error(clsErr.message);

  const [makeupRows, classRates] = await Promise.all([
    repo.readMakeups(supabase, tenantId, monthStart, monthEnd),
    repo.readClassRates(supabase, classes),
  ]);

  const { data: trialRates, error: trialRateErr } = await repo.readTrialRates(supabase, tenantId);

  if (trialRateErr) throw new Error(trialRateErr.message);


  const classIds = (classes ?? []).map((c) => c.id as string);
  const [allSessions, allBookings, allEnrolments] = await Promise.all([
    repo.readSessionsIn(supabase, classIds, monthStart, monthEnd),
    repo.readBookingsIn(supabase, classIds, monthStart, monthEnd),
    repo.readEnrolmentsIn(supabase, classIds),
  ]);

  const sessionsByClass = groupBy(allSessions, (s) => s.class_id);
  for (const list of sessionsByClass.values()) {
    list.sort((a, b) => a.session_date.localeCompare(b.session_date));
  }
  const bookingsByClass = groupBy(allBookings, (b) => b.class_id);
  const enrolmentsByClass = groupBy(allEnrolments, (e) => e.class_id);

  const marks = await repo.readAttendanceIn(supabase, allSessions.map((s) => s.id));
  const attendanceBySession = groupBy(marks, (a) => a.lesson_session_id);

  const tenantBillableStudentIds = [
    ...new Set([
      ...allEnrolments.map((e) => e.student_id),
      ...marks.map((a) => a.student_id),
    ]),
  ];
  const [allParentStudents, allBilledStudents, lessonDecisions] = await Promise.all([
    repo.readParentStudentsIn(supabase, tenantBillableStudentIds),
    repo.readStudentNamesIn(supabase, tenantBillableStudentIds),
    readLessonDecisions(supabase, tenantId, marks),
  ]);
  const parentStudentsByStudent = groupBy(allParentStudents, (ps) => ps.student_id);
  for (const mark of marks) {
    const decision = lessonDecisions.get(`${mark.lesson_session_id}:${mark.student_id}`)!;
    const links = parentStudentsByStudent.get(mark.student_id) ?? [];
    if (decision.disposition === "invoice" && (links.length !== 1 || links[0].parent_id !== decision.parent_id)) {
      throw new Error("Invoice parent does not match the current student link");
    }
    if (decision.disposition === "unclaimed" && links.length) {
      throw new Error("An unclaimed lesson now has a parent");
    }
  }
  const studentNameById = new Map(allBilledStudents.map((s) => [s.id, s.full_name]));

  return {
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
    lessonDecisions,
  };
}
