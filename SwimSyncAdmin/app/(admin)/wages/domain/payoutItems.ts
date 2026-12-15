
export type PayoutItem = {
  id: string;
  lesson_session_id: string;
  class_title: string;
  session_date: string;
  basis: string;
  minutes: number | null;
  amount: number;
  is_adjustment: boolean;
  original_period: string | null;
};

export type SessionRosterRow = {
  lesson_session_id: string;
  coach_id: string;
};

export type LessonLineKind =
  | "ordinary"
  | "assigned"
  | "shadow"
  | "reassigned"
  | "corrected";

export type LessonLine = {
  lesson_session_id: string;
  class_title: string;
  session_date: string;
  amount: number;
  items: PayoutItem[];
  kind: LessonLineKind;
  hasAdjustment: boolean;
  adjustedPeriods: string[];
};

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function buildLessonLines(
  items: readonly PayoutItem[],
  rosterRows: readonly SessionRosterRow[],
  coachId: string,
  shadowedSessionIds: ReadonlySet<string> = new Set()
): LessonLine[] {
  const bySession = new Map<string, PayoutItem[]>();
  for (const item of items) {
    const list = bySession.get(item.lesson_session_id);
    if (list) list.push(item);
    else bySession.set(item.lesson_session_id, [item]);
  }

  const lines: LessonLine[] = [];
  for (const [lesson_session_id, group] of bySession) {
    const cents = group.reduce((sum, i) => sum + toCents(i.amount), 0);
    const adjustments = group.filter((i) => i.is_adjustment);

    lines.push({
      lesson_session_id,
      class_title: group[0].class_title,
      session_date: group[0].session_date,
      amount: cents / 100,
      items: group,
      kind: lineKind(
        rosterRows,
        lesson_session_id,
        coachId,
        group,
        shadowedSessionIds
      ),
      hasAdjustment: adjustments.length > 0,
      adjustedPeriods: [
        ...new Set(
          adjustments
            .map((i) => i.original_period)
            .filter((p): p is string => Boolean(p))
        ),
      ].sort(),
    });
  }

  return lines.sort(
    (a, b) =>
      a.session_date.localeCompare(b.session_date) ||
      a.class_title.localeCompare(b.class_title)
  );
}

function lineKind(
  rosterRows: readonly SessionRosterRow[],
  sessionId: string,
  coachId: string,
  group: readonly PayoutItem[],
  shadowedSessionIds: ReadonlySet<string>
): LessonLineKind {
  const forSession = rosterRows.filter((r) => r.lesson_session_id === sessionId);
  const mine = forSession.find((r) => r.coach_id === coachId);

  if (mine) return "assigned";
  if (shadowedSessionIds.has(sessionId)) return "shadow";
  if (forSession.length > 0) return "reassigned";
  if (group.every((i) => i.is_adjustment)) return "corrected";
  return "ordinary";
}

export type PayoutSummary = {
  lessons: number;
  itemTotal: number;
  adjustmentTotal: number;
};

export function summarisePayout(lines: readonly LessonLine[]): PayoutSummary {
  let cents = 0;
  let adjustmentCents = 0;
  let lessons = 0;

  for (const line of lines) {
    if (line.items.some((i) => !i.is_adjustment)) lessons++;
    for (const item of line.items) {
      cents += toCents(item.amount);
      if (item.is_adjustment) adjustmentCents += toCents(item.amount);
    }
  }

  return {
    lessons,
    itemTotal: cents / 100,
    adjustmentTotal: adjustmentCents / 100,
  };
}

export function grossMatchesItems(
  grossAmount: number,
  summary: PayoutSummary
): boolean {
  return toCents(grossAmount) === toCents(summary.itemTotal);
}
