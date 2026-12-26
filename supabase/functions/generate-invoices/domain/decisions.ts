import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import { IN_CHUNK } from "../constants.ts";
import { readDecisionsIn } from "../dao/billing.repo.ts";

export type Disposition = { disposition: string; parent_id: string | null };
type Mark = { id: string; lesson_session_id: string; student_id: string; status: string };
const dispositions = new Set(["invoice", "unclaimed", "waived", "free", "invoiced", "funded", "settled", "closed", "reported_late"]);

export async function readLessonDecisions(
  db: SupabaseClient<Database>, school: string, marks: readonly Mark[]
): Promise<Map<string, Disposition>> {
  const decisions = new Map<string, Disposition>();
  const ids = new Set(marks.map((m) => m.id));
  if (ids.size !== marks.length) throw new Error("Duplicate attendance");
  for (let i = 0; i < marks.length; i += IN_CHUNK) {
    const pending = new Map(marks.slice(i, i + IN_CHUNK).map((m) => [m.id, m]));
    const { data, error, count } = await readDecisionsIn(db, school, [...pending.keys()]);
    if (error) throw new Error("Lesson decision read failed: " + error.code, { cause: error });
    if (!data || data.length !== pending.size || count !== pending.size) {
      throw new Error("Incomplete lesson charges");
    }
    for (const row of data) {
      const m = pending.get(row.id);
      const key = row.lesson_session_id + ":" + row.student_id;
      const parent: string | null = row.parent_id;
      if (!m || row.lesson_session_id !== m.lesson_session_id || row.student_id !== m.student_id ||
          row.status !== m.status || decisions.has(key) || !dispositions.has(row.disposition) ||
          (parent !== null && (typeof parent !== "string" || !parent)) ||
          (row.disposition === "invoice" && !parent) ||
          (row.disposition === "unclaimed" && parent !== null)) {
        throw new Error("Lesson charges changed during billing");
      }
      pending.delete(row.id);
      decisions.set(key, { disposition: row.disposition, parent_id: parent });
    }
  }
  return decisions;
}
