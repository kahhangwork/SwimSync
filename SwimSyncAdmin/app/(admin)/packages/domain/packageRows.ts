
import { childLabels, type LabelledChild } from "@/lib/childLabels";
import { formatSgStamp } from "@/lib/lessonDates";
import { personLabels, type LabelledPerson } from "@/lib/personLabels";
import { DMY, money } from "../constants";
import type { Category, ChildOption, Product, Purchase, ParentOption, LiveRefund } from "../types";
import type {
  CategoryRow,
  ChildRow,
  ParentOptionRow,
} from "../dao/packages.repo";

export function mapCategories(rows: CategoryRow[] | null): Category[] {
  return (rows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    class_count: (c.classes ?? []).length,
    default_product_id: c.default_product_id ?? null,
    default_capacity: c.default_capacity ?? null,
  }));
}

export function childOptionsByParent(rows: ChildRow[] | null): Map<string, ChildOption[]> {
  const map = new Map<string, LabelledChild[]>();
  for (const r of rows ?? []) {
    const s = Array.isArray(r.students) ? r.students[0] : r.students;
    if (!s?.is_active || !s?.id || !s?.full_name) continue;
    const arr = map.get(r.parent_id) ?? [];
    arr.push({ id: s.id, full_name: s.full_name, date_of_birth: s.date_of_birth ?? null });
    map.set(r.parent_id, arr);
  }
  return new Map([...map].map(([parent, children]) => [
    parent,
    [...childLabels(children)].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  ]));
}

export function mapParents(rows: ParentOptionRow[] | null): ParentOption[] {
  const parents = (rows ?? [])
    .map((r) => ({
      id: r.parents?.id,
      name:
        r.parents?.profiles?.full_name ?? r.parents?.profiles?.email ?? "",
      email: r.parents?.profiles?.email,
    }))
    .filter((p) => p.id) as LabelledPerson[];
  const labels = personLabels(parents);
  return parents.map((p) => ({ id: p.id, name: labels.get(p.id) ?? p.name }));
}


export const activeProducts = (products: Product[], charging: boolean): Product[] =>
  products.filter((p) => p.is_active && (charging || !p.no_expiry));


export type RefundState = "none" | "can_record" | "recorded" | "recorded_readonly";

export const refundCap = (p: Purchase): number =>
  p.carried_over_start ? p.value_remaining : p.amount_payable;

export function refundState(
  p: Purchase,
  refunds: Map<string, LiveRefund> | null,
  canEdit: boolean
): RefundState {
  if (refunds === null) return "none";
  if (p.status !== "cancelled" || !p.confirmed_at || !(refundCap(p) > 0)) return "none";
  if (refunds.has(p.id)) return canEdit ? "recorded" : "recorded_readonly";
  return canEdit ? "can_record" : "none";
}

export function packageStudents(p: Pick<Purchase, "student_id" | "student_name" | "children">): string[] {
  return p.student_id ? [p.student_name ?? "One child"] : p.children;
}

function extension(days: number, why: string): string[] {
  return days > 0 ? [`+${days} day${days === 1 ? "" : "s"} · ${why}`] : [];
}

export function packageDetails(p: Purchase, refund: LiveRefund | undefined): string[] {
  return [
    ...(p.student_id ? ["For this child only, not shared with siblings"] : []),
    ...(p.carried_over_start
      ? [
          `Brought in ${p.start_date ? formatSgStamp(p.start_date, DMY) : ""} · ${p.carried_over_lessons} left then`,
        ]
      : []),
    ...(p.no_expiry ? [] : [
      ...extension(p.holiday_extension_days, "public holidays"),
      ...extension(p.cancel_extension_days, "cancelled lessons"),
      ...extension(p.manual_extension_days, "manual"),
    ]),
    ...(refund
      ? [`Refunded ${money(refund.amount)} on ${formatSgStamp(refund.refunded_on, DMY)}${refund.note ? ` — ${refund.note}` : ""}`]
      : []),
  ];
}
