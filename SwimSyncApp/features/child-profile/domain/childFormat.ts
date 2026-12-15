import { formatSgStamp } from "@/lib/lessonDates";
import type { GradeLevel } from "@/lib/skillProgress";
import type { ChildDetail } from "../types";
import type {
  OutstandingInvoiceRow,
  ParentBalancesRow,
  SkillProgressRow,
  StudentProfileRow,
} from "../dao/childProfile.repo";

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

export function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return formatSgStamp(dateStr, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function classesOf(student: StudentProfileRow): ChildDetail["classes"] {
  return (student.student_class_enrolments ?? [])
    .filter((e) => e.is_active && e.classes)
    .map((e) => {
      const cls = e.classes!;
      return {
        coach_name: cls?.coaches?.profiles?.full_name ?? null,
        day: cls?.day_of_week ?? null,
        time: `${formatTime(cls.start_time)} – ${formatTime(cls.end_time)}`,
        location: cls?.locations?.name ?? null,
        location_address: cls?.locations?.address ?? null,
        location_notes: cls?.locations?.notes ?? null,
      };
    });
}

export function outstandingOf(invoices: OutstandingInvoiceRow[] | null): number {
  return (invoices ?? []).reduce(
    (sum: number, inv) => sum + Number(inv.net_amount),
    0
  );
}

export function creditOf(parentRecord: ParentBalancesRow | null): number {
  return (parentRecord?.parent_tenant_balances ?? []).reduce(
    (sum: number, b) => sum + Number(b.credit_balance ?? 0),
    0
  );
}

export function childDetailOf(
  student: StudentProfileRow,
  classes: ChildDetail["classes"],
  scaleRows: GradeLevel[] | null,
  progressRows: SkillProgressRow[] | null,
  outstandingAmount: number,
  creditBalance: number
): ChildDetail {
  return {
    id: student.id,
    full_name: student.full_name,
    date_of_birth: student.date_of_birth,
    gender: student.gender,
    level_label: student.tenant_levels?.label ?? null,
    level_note: student.tenant_levels?.note ?? null,
    level_skills: (student.tenant_levels?.tenant_level_skills ?? []).map(
      (sk) => ({ id: sk.id, label: sk.label, sort_order: sk.sort_order })
    ),
    skill_grades: Object.fromEntries(
      (progressRows ?? []).map((p) => [p.skill_id, p.grade_level_id])
    ),
    scale: scaleRows ?? [],
    notes: student.notes,
    assignment_status: student.assignment_status,
    is_active: student.is_active,
    classes,
    outstanding_amount: outstandingAmount,
    credit_balance: creditBalance,
  };
}
