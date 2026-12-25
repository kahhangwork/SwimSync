
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import { ChargesUnreadable } from "../orderingGuard.ts";
import { groupBy } from "./groupBy.ts";

export type Phase1 = Awaited<ReturnType<typeof readPhase1>>;

export async function readPhase1(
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

  const attendanceBySession = groupBy(
    await repo.readAttendanceIn(supabase, allSessions.map((s) => s.id)),
    (a) => a.lesson_session_id
  );

  const tenantBillableStudentIds = [
    ...new Set([
      ...allEnrolments.map((e) => e.student_id),
      ...[...attendanceBySession.values()].flat().map((a) => a.student_id),
    ]),
  ];
  const [allParentStudents, allBilledStudents] = await Promise.all([
    repo.readParentStudentsIn(supabase, tenantBillableStudentIds),
    repo.readStudentNamesIn(supabase, tenantBillableStudentIds),
  ]);
  const missedSessionIds = [...attendanceBySession.values()].flat()
    .filter((a) => a.status === "absent").map((a) => a.lesson_session_id);
  const charged = await repo.readChargedMissesIn(supabase, missedSessionIds).catch((err) => {
    console.error(`[phase1] missed lesson charges unreadable for tenant ${tenantId}: ${String(err)}`);
    throw new ChargesUnreadable(`Could not check ${monthStart.slice(0, 7)} for missed lesson charges, so no invoices were made. Try again.`);
  });
  const chargedMisses = new Set(charged.map((d) => `${d.lesson_session_id}:${d.student_id}`));
  const parentStudentsByStudent = groupBy(allParentStudents, (ps) => ps.student_id);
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
    chargedMisses,
  };
}
