
import { formatSgStamp } from "@/lib/lessonDates";
import { formatSgd } from "@/lib/money";

export type PackageUsageRow = {
  lesson_date: string;
  student_id: string;
  student_name: string;
  class_title: string;
  amount: number | string;
  source: string;
  applied_at: string;
  reversed_at: string | null;
};

export type UsageLine = {
  key: string;
  date: string;
  who: string;
  amount: string;
  returned: boolean;
  note: string | null;
};

const money = formatSgd;

export function usageLines(rows: PackageUsageRow[]): UsageLine[] {
  return rows.map((r) => ({
    key: `${r.lesson_date}:${r.student_id}:${r.applied_at}`,
    date: formatSgStamp(r.lesson_date, { day: "numeric", month: "short", year: "numeric" }),
    who: `${r.student_name} · ${r.class_title}`,
    amount: money(r.amount),
    returned: r.reversed_at !== null,
    note: r.source === "invoice" ? "On a monthly invoice" : null,
  }));
}

export function usageToggleLabel(open: boolean, rows: PackageUsageRow[] | null): string {
  if (open) return "Hide lessons used";
  if (!rows) return "Show lessons used";
  const used = rows.filter((r) => r.reversed_at === null).length;
  return `Show lessons used (${used})`;
}
