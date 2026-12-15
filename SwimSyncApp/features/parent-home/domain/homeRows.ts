import { WEEKDAY_ORDER } from "../constants";
import type { Child, ChildClass } from "../types";
import type { HomeBookingRow, HomeOutstandingRow, ParentHomeRow } from "../dao/parentHome.repo";

export function formatTime(time: string | null): string | null {
  if (!time) return null;
  const [h, m] = time.split(":");
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${m} ${ampm}`;
}

export function capitalize(str: string | null): string {
  if (!str) return "—";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function totalCredit(parent: ParentHomeRow): number {
  const balances = parent.parent_tenant_balances ?? [];
  return balances.reduce((sum: number, b) => sum + Number(b.credit_balance ?? 0), 0);
}

export function mapChildren(parent: ParentHomeRow): Child[] {
  return (parent.parent_students ?? []).map((ps) => {
    const s = ps.students!;
    const classes: ChildClass[] = (s.student_class_enrolments ?? [])
      .filter((e) => e.is_active && e.classes)
      .map((e) => {
        const cls = e.classes!;
        return {
          coach_name: cls?.coaches?.profiles?.full_name ?? null,
          day: cls?.day_of_week ?? null,
          time: `${formatTime(cls.start_time)} – ${formatTime(cls.end_time)}`,
          location: cls?.locations?.name ?? null,
        };
      })
      .sort(
        (a: ChildClass, b: ChildClass) =>
          WEEKDAY_ORDER.indexOf(a.day ?? "") - WEEKDAY_ORDER.indexOf(b.day ?? "")
      );

    return {
      id: s.id,
      full_name: s.full_name,
      assignment_status: s.assignment_status,
      is_active: s.is_active,
      classes,
      trial: null,
      makeup: null,
    };
  });
}

export function firstBookingByStudent(
  rows: HomeBookingRow[] | null,
  fallback: string
): Map<string, { class_title: string; session_date: string }> {
  const byStudent = new Map<string, { class_title: string; session_date: string }>();
  for (const b of rows ?? []) {
    if (!byStudent.has(b.student_id)) {
      byStudent.set(b.student_id, {
        class_title: b.classes?.title ?? fallback,
        session_date: b.session_date,
      });
    }
  }
  return byStudent;
}

export function totalOutstandingOf(invoices: HomeOutstandingRow[] | null): number {
  return (invoices ?? []).reduce(
    (sum: number, inv) => sum + Number(inv.net_amount),
    0
  );
}
