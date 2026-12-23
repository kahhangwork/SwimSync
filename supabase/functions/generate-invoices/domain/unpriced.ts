import type { EarlyReturn, InvoiceItem, UnclaimedStudent, UnpricedClass } from "../types.ts";

export type UnpricedLesson = {
  class_id: string;
  class_title: string;
  day_of_week: string | null;
  start_time: string | null;
  coach_name: string | null;
  lesson_session_id: string;
  student_id: string;
  session_date: string;
};

const keyOf = (l: { lesson_session_id: string; student_id: string }) =>
  `${l.lesson_session_id}:${l.student_id}`;

export function unpricedClasses(
  lessons: readonly UnpricedLesson[],
  parentItems: ReadonlyMap<string, readonly InvoiceItem[]>,
  alreadyInvoiced: ReadonlySet<string>
): UnpricedClass[] {
  const billed = new Set(
    [...parentItems].flatMap(([parentId, items]) => alreadyInvoiced.has(parentId) ? [] : items.map(keyOf))
  );
  const byClass = new Map<string, { first: UnpricedLesson; sessions: Set<string> }>();
  for (const l of lessons) {
    if (!billed.has(keyOf(l))) continue;
    const seen = byClass.get(l.class_id);
    if (!seen) {
      byClass.set(l.class_id, { first: l, sessions: new Set([l.lesson_session_id]) });
      continue;
    }
    seen.sessions.add(l.lesson_session_id);
    if (l.session_date < seen.first.session_date) seen.first = l;
  }
  return [...byClass.values()]
    .map(({ first, sessions }) => ({
      class_id: first.class_id,
      class_title: first.class_title,
      day_of_week: first.day_of_week,
      start_time: first.start_time,
      coach_name: first.coach_name,
      first_session_date: first.session_date,
      lessons: sessions.size,
    }))
    .sort((a, b) => a.class_title.localeCompare(b.class_title) || a.class_id.localeCompare(b.class_id));
}

function unpricedMessage(classes: readonly UnpricedClass[]): string {
  const named = classes.map((c) => `${c.class_title} (${c.lessons} lesson${c.lessons === 1 ? "" : "s"})`);
  const what = classes.length === 1
    ? `${named[0]} is still priced S$0.`
    : `${classes.length} classes are still priced S$0: ${named.join(", ")}.`;
  return `${what} Set the price, then generate again.`;
}

export function unpricedStop(c: {
  tenantId: string;
  billingMonth: string;
  mode: "auto" | "manual";
  force: boolean;
  unpriced: UnpricedClass[];
  unclaimedBillable: number;
  unclaimedStudents: UnclaimedStudent[];
  log: unknown[];
}): EarlyReturn {
  return {
    tenant_id: c.tenantId,
    billing_month: c.billingMonth,
    mode: c.mode,
    forced: c.force,
    status: "class_without_price",
    invoices_created: 0,
    sealed: false,
    unpriced: c.unpriced,
    unclaimed_billable: c.unclaimedBillable,
    ...(c.unclaimedStudents.length ? { unclaimed_students: c.unclaimedStudents } : {}),
    message: unpricedMessage(c.unpriced),
    results: c.log,
  };
}
