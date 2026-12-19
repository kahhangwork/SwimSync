
import { matchesAnyField } from "@/lib/tableSearch";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY, money } from "../constants";
import type { Category, ChildOption, Product, Purchase, ParentOption, LiveRefund } from "../types";
import type {
  CategoryRow,
  ChildRow,
  ParentOptionRow,
  ProductRow,
  PurchaseRow,
  RefundRow,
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

export function mapProducts(rows: ProductRow[] | null): Product[] {
  return (rows ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    category_id: p.category_id,
    category_name: p.class_categories?.name ?? null,
    lesson_count: p.lesson_count,
    rate_per_lesson: Number(p.rate_per_lesson),
    validity_weeks: p.validity_weeks,
    is_active: p.is_active,
    holder_count: (p.parent_packages ?? []).filter(
      (x) => x.status !== "cancelled"
    ).length,
    single_child: !!p.single_child,
  }));
}

export function childrenByParent(rows: ChildRow[] | null): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const r of rows ?? []) {
    const s = Array.isArray(r.students) ? r.students[0] : r.students;
    if (!s?.is_active || !s?.full_name) continue;
    const arr = map.get(r.parent_id) ?? [];
    arr.push(s.full_name);
    map.set(r.parent_id, arr);
  }
  return map;
}

export function childOptionsByParent(rows: ChildRow[] | null): Map<string, ChildOption[]> {
  const map = new Map<string, ChildOption[]>();
  for (const r of rows ?? []) {
    const s = Array.isArray(r.students) ? r.students[0] : r.students;
    if (!s?.is_active || !s?.id || !s?.full_name) continue;
    const arr = map.get(r.parent_id) ?? [];
    arr.push({ id: s.id, name: s.full_name });
    map.set(r.parent_id, arr);
  }
  for (const arr of map.values()) arr.sort((a, b) => a.name.localeCompare(b.name));
  return map;
}

export function lessonsLeft(valueRemaining: number, ratePerLesson: number): number {
  const rate = Math.round(ratePerLesson * 100);
  if (!(rate > 0)) return 0;
  return Math.max(0, Math.floor(Math.round(valueRemaining * 100) / rate));
}

export function mapPurchases(
  rows: PurchaseRow[] | null,
  childrenMap: Map<string, string[]>
): Purchase[] {
  return (rows ?? []).map((p) => ({
    id: p.id,
    parent_id: p.parent_id,
    parent_name:
      p.parents?.profiles?.full_name ??
      p.parents?.profiles?.email ??
      "Unknown",
    name: p.name,
    category_name: p.class_categories?.name ?? null,
    lesson_count: p.lesson_count,
    rate_per_lesson: Number(p.rate_per_lesson),
    total_value: Number(p.total_value),
    amount_payable: Number(p.amount_payable),
    discount_amount: Number(p.discount_amount),
    value_remaining: Number(p.value_remaining),
    lessons_remaining: lessonsLeft(Number(p.value_remaining), Number(p.rate_per_lesson)),
    status: p.status,
    confirmed_at: p.confirmed_at ?? null,
    product_id: p.product_id,
    requested_at: p.requested_at,
    start_date: p.start_date,
    expires_on: p.expires_on,
    holiday_extension_days: p.holiday_extension_days ?? 0,
    cancel_extension_days: p.cancel_extension_days ?? 0,
    manual_extension_days: p.manual_extension_days ?? 0,
    reference_number: p.reference_number ?? null,
    offered_by: p.offered_by ?? null,
    paid_claimed_at: p.paid_claimed_at ?? null,
    superseded_by: p.superseded_by ?? null,
    public_token: p.public_token ?? null,
    children: childrenMap.get(p.parent_id) ?? [],
    student_id: p.student_id ?? null,
    student_name: p.student_id ? (p.students?.full_name ?? "One child") : null,
    carried_over_start: p.carried_over_start ?? null,
    carried_over_lessons: p.carried_over_lessons ?? null,
  }));
}

export function mapParents(rows: ParentOptionRow[] | null): ParentOption[] {
  return (rows ?? [])
    .map((r) => ({
      id: r.parents?.id,
      name:
        r.parents?.profiles?.full_name ?? r.parents?.profiles?.email ?? "",
    }))
    .filter((p) => p.id) as ParentOption[];
}


export const pendingPurchases = (purchases: Purchase[]): Purchase[] =>
  purchases.filter((p) => p.status === "pending");

export const supersededPurchases = (purchases: Purchase[]): Purchase[] =>
  purchases.filter((p) => p.status === "cancelled" && p.superseded_by);

export const heldPurchases = (purchases: Purchase[]): Purchase[] =>
  purchases.filter(
    (p) => p.status !== "pending" && !(p.status === "cancelled" && p.superseded_by)
  );

export const heldMatching = (held: Purchase[], search: string): Purchase[] =>
  held.filter((p) =>
    matchesAnyField(p, search, [
      (r) => r.parent_name,
      (r) => r.name,
      (r) => r.reference_number,
    ])
  );

export const activeProducts = (products: Product[]): Product[] =>
  products.filter((p) => p.is_active);


export function refundsByPackage(rows: RefundRow[] | null): Map<string, LiveRefund> {
  const m = new Map<string, LiveRefund>();
  for (const r of rows ?? []) {
    m.set(r.parent_package_id, {
      id: r.id,
      parent_package_id: r.parent_package_id,
      amount: Number(r.amount),
      refunded_on: r.refunded_on,
      note: r.note ?? null,
    });
  }
  return m;
}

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
    ...extension(p.holiday_extension_days, "public holidays"),
    ...extension(p.cancel_extension_days, "cancelled lessons"),
    ...extension(p.manual_extension_days, "manual"),
    ...(refund
      ? [`Refunded ${money(refund.amount)} on ${formatSgStamp(refund.refunded_on, DMY)}${refund.note ? ` — ${refund.note}` : ""}`]
      : []),
  ];
}
