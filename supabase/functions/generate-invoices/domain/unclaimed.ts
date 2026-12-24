
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import * as repo from "../dao/billing.repo.ts";
import type { UnclaimedStudent } from "../types.ts";
import { settledLessons } from "./settled.ts";

export async function reduceUnclaimed(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  unclaimedAttendance: readonly { student_id: string; session_date: string }[]
): Promise<{ unclaimedStudents: UnclaimedStudent[]; unclaimedBillable: number }> {
  const unclaimedStudentIds = [
    ...new Set(unclaimedAttendance.map((u) => u.student_id)),
  ];

  let unclaimedStudents: UnclaimedStudent[] = [];
  if (unclaimedStudentIds.length) {
    const isSettled = await settledLessons(supabase, tenantId, unclaimedStudentIds);
    const unsettled = unclaimedAttendance.filter((u) => !isSettled(u));

    if (unsettled.length) {
      const { data: names } = await repo.readUnsettledNames(supabase, unsettled);
      const nameById = new Map(
        (names ?? []).map((n) => [n.id as string, n.full_name as string])
      );

      const byStudent = new Map<string, string[]>();
      for (const u of unsettled) {
        const dates = byStudent.get(u.student_id) ?? [];
        dates.push(u.session_date);
        byStudent.set(u.student_id, dates);
      }

      unclaimedStudents = [...byStudent.entries()]
        .map(([student_id, dates]) => {
          const sorted = [...dates].sort();
          return {
            student_id,
            student_name: nameById.get(student_id) ?? null,
            lessons: sorted.length,
            earliest_session_date: sorted[0],
            latest_session_date: sorted[sorted.length - 1],
          };
        })
        .sort((a, b) =>
          a.earliest_session_date.localeCompare(b.earliest_session_date)
        );
    }
  }

  const unclaimedBillable = unclaimedStudents.reduce(
    (sum, u) => sum + u.lessons,
    0
  );

  return { unclaimedStudents, unclaimedBillable };
}
