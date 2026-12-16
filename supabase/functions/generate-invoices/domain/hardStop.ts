
import type { BlockingLesson, EarlyReturn, UnclaimedStudent } from "../types.ts";
import { timingsSince } from "./timings.ts";

export function incompleteAttendanceStop(c: {
  tenantId: string;
  billingMonth: string;
  mode: "auto" | "manual";
  force: boolean;
  blocking: BlockingLesson[];
  classesIncomplete: number;
  deferredParents: ReadonlySet<string>;
  unclaimedBillable: number;
  unclaimedStudents: UnclaimedStudent[];
  log: unknown[];
  tStart: number;
  tGuards: number;
}): EarlyReturn {
  const {
    tenantId,
    billingMonth,
    mode,
    force,
    blocking,
    classesIncomplete,
    deferredParents,
    unclaimedBillable,
    unclaimedStudents,
    log,
    tStart,
    tGuards,
  } = c;
  blocking.sort(
    (a, b) =>
      a.session_date.localeCompare(b.session_date) ||
      a.class_title.localeCompare(b.class_title)
  );
  return {
    tenant_id: tenantId,
    billing_month: billingMonth,
    mode,
    forced: force,
    status: "incomplete_attendance",
    invoices_created: 0,
    classes_still_incomplete: classesIncomplete,
    parents_deferred: deferredParents.size,
    unclaimed_billable: unclaimedBillable,
    ...(unclaimedStudents.length ? { unclaimed_students: unclaimedStudents } : {}),
    sealed: false,
    blocking,
    message:
      `Cannot generate invoices for ${billingMonth}: ${blocking.length} lesson(s) still have unmarked attendance. Mark them — or mark them cancelled if the lesson did not run — then generate again.`,
    results: log,
    timings_ms: timingsSince(tStart, tGuards, performance.now(), null),
  };
}
