import type { MakeupClass } from "../types";
import type { MakeupClassRow, MakeupEnrolRow } from "../dao/attendance.repo";

export function mapMakeupData(
  classRows: MakeupClassRow[],
  enrolRows: MakeupEnrolRow[]
): {
  makeupClasses: MakeupClass[];
  enrolmentSet: Set<string>;
  ownClassesByStudent: Map<string, Set<string>>;
} {
  const set = new Set<string>();
  const byStudent = new Map<string, Set<string>>();
  for (const e of enrolRows) {
    const sid = e.student_id as string;
    const cid = e.class_id as string;
    set.add(`${sid}:${cid}`);
    const own = byStudent.get(sid) ?? new Set<string>();
    own.add(cid);
    byStudent.set(sid, own);
  }
  return { makeupClasses: (classRows ?? []) as MakeupClass[], enrolmentSet: set, ownClassesByStudent: byStudent };
}
