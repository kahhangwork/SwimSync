import { toSgDate } from "@/lib/lessonDates";
import type { Bill, BillState, Credit, InvoiceDetail, Pack, Payment, Product } from "../types";
import type { CreditRow, InvoiceRow, PackageRow, ProductRow } from "../dao/family.repo";
import type { LiveBalanceRow } from "../dao/family.rpc";
import { isBilledLine, lessonCount, listOf, monthName } from "./format";

function stateOf(row: { paid_claimed_at: string | null; not_received_at: string | null }): BillState {
  if (row.paid_claimed_at) return "waiting";
  return row.not_received_at ? "lost" : "due";
}

export function packsOf(rows: PackageRow[], live: LiveBalanceRow[], names: Map<string, string>): Pack[] {
  const balance = new Map(live.map((b) => [b.parent_package_id, b.live_lessons_remaining]));
  return rows
    .filter((p) => p.status === "active")
    .map((p) => {
      const left = balance.get(p.id);
      if (left === undefined || left === null) throw new Error("a package has no balance");
      return {
        id: p.id,
        schoolId: p.tenant_id,
        childId: p.student_id,
        child: p.student_id ? (names.get(p.student_id) ?? "your child") : null,
        categoryId: p.category_id,
        category: p.class_categories?.name ?? null,
        count: p.lesson_count,
        left: Number(left),
        rate: Number(p.rate_per_lesson),
        total: Number(p.total_value),
        startsOn: p.start_date,
        endsOn: p.no_expiry ? null : p.expires_on,
        reference: p.reference_number,
        holidayDays: p.no_expiry ? 0 : p.holiday_extension_days,
        cancelDays: p.no_expiry ? 0 : p.cancel_extension_days,
        confirmedAt: p.confirmed_at ?? "",
      };
    })
    .sort((a, b) => (a.endsOn ?? "9999").localeCompare(b.endsOn ?? "9999"));
}

type Issued = { student_name: string | null; student_id: string };
type NameOf = (row: Issued) => string;

export function issuedName(students: { id: string; full_name: string }[], names: Map<string, string>): NameOf {
  const now = new Map(students.map((s) => [s.id, s.full_name]));
  return (row) => {
    const then = row.student_name?.trim();
    return (!then || then === now.get(row.student_id)?.trim() ? names.get(row.student_id) : null) ?? (then || "Your child");
  };
}

export function creditsOf(rows: CreditRow[], nameOf: NameOf): (Credit & { invoiceId: string; usedOn: string[] })[] {
  return rows.map((c) => {
    const uses = c.credit_applications.filter((u) => u.reversed_at === null);
    const used = uses.reduce((n, u) => n + Math.round(Number(u.amount) * 100), 0);
    return {
      id: c.id,
      schoolId: c.tenant_id,
      child: nameOf(c),
      amount: Number(c.amount),
      date: c.invoice_items?.session_date ?? null,
      was: c.original_status,
      now: c.corrected_status,
      left: c.status === "applied" ? 0 : Math.max(0, Math.round(Number(c.amount) * 100) - used) / 100,
      invoiceId: c.invoice_id,
      usedOn: [...uses.map((u) => u.invoice_id), ...(c.applied_to_invoice_id ? [c.applied_to_invoice_id] : [])],
    };
  });
}

export function invoicesOf(
  rows: InvoiceRow[],
  credits: ReturnType<typeof creditsOf>,
  nameOf: NameOf,
  today: string
): InvoiceDetail[] {
  return rows.map((inv) => {
    const items = [...inv.invoice_items].sort((a, b) => a.session_date.localeCompare(b.session_date));
    const charged = items.filter((i) => isBilledLine(i.attendance_status));
    const who = listOf([...new Set(charged.map((i) => nameOf(i)))]);
    return {
      id: inv.id,
      schoolId: inv.tenant_id,
      title: monthName(inv.billing_month, today),
      what: who ? `${who}, ${lessonCount(charged.length)}` : "",
      reference: inv.reference_number,
      lines: items.map((i) => ({
        id: i.id,
        child: nameOf(i),
        date: i.session_date,
        title: i.class_title,
        amount: Number(i.amount),
        status: i.attendance_status,
      })),
      gross: Number(inv.gross_amount),
      packageApplied: Number(inv.package_applied),
      referralDiscount: Number(inv.referral_discount),
      creditApplied: Number(inv.credit_applied),
      adjustment: Number(inv.balance_adjustment),
      net: Number(inv.net_amount),
      paid: inv.status === "paid",
      claimed: inv.status === "outstanding" && inv.paid_claimed_at !== null,
      paidOn: inv.paid_at ? toSgDate(inv.paid_at) : null,
      creditsUsed: credits.filter((c) => c.usedOn.includes(inv.id)),
      corrections: credits.filter((c) => c.invoiceId === inv.id),
    };
  });
}

export function billsOf(
  invoices: InvoiceRow[],
  details: InvoiceDetail[],
  packages: PackageRow[],
  names: Map<string, string>
): Bill[] {
  const byId = new Map(details.map((d) => [d.id, d]));
  const monthly = invoices
    .filter((i) => i.status === "outstanding")
    .map((i): Bill => {
      const d = byId.get(i.id)!;
      return {
        kind: "invoice",
        id: i.id,
        schoolId: i.tenant_id,
        state: stateOf(i),
        claimedAt: i.paid_claimed_at,
        amount: d.net,
        title: d.title,
        what: d.what ? `${d.what} in ${d.title}` : d.title,
        category: null,
        reference: i.reference_number,
        due: i.due_date,
        overdue: i.is_overdue === true,
        offered: false,
        noEnd: false,
        discount: null,
      };
    })
    .reverse();
  const prepaid = packages
    .filter((p) => p.status === "pending")
    .map((p): Bill => {
      const what = `${lessonCount(p.lesson_count)}${p.student_id ? ` for ${names.get(p.student_id) ?? "your child"}` : ""}`;
      return {
        kind: "package",
        id: p.id,
        schoolId: p.tenant_id,
        state: Number(p.amount_payable) <= 0 ? "free" : stateOf(p),
        claimedAt: p.paid_claimed_at,
        amount: Number(p.amount_payable),
        title: what,
        what,
        category: p.class_categories?.name ?? null,
        reference: p.reference_number,
        due: null,
        overdue: false,
        offered: p.offered_by !== null,
        noEnd: p.no_expiry,
        discount: Number(p.discount_amount) > 0 ? { off: Number(p.discount_amount), from: Number(p.total_value) } : null,
      };
    });
  return [...monthly, ...prepaid];
}

export const toPayCount = (bills: readonly Bill[]) => bills.filter((b) => b.state === "due" || b.state === "lost").length;

export function paymentsOf(details: InvoiceDetail[], packages: PackageRow[], names: Map<string, string>): Payment[] {
  const monthly = details
    .filter((d) => d.paid)
    .map((d): Payment => ({
      key: `invoice:${d.id}`,
      schoolId: d.schoolId,
      title: d.title,
      what: d.what ? `Monthly invoice, ${d.what}` : "Monthly invoice",
      amount: d.net,
      paidOn: d.paidOn,
      cancelled: false,
      cancelledOn: null,
      reference: d.reference,
      invoiceId: d.id,
      packageId: null,
    }));
  const prepaid = packages
    .filter((p) => (p.status === "active" || (p.status === "cancelled" && p.confirmed_at !== null)) && p.carried_over_start === null)
    .map((p): Payment => ({
      key: `package:${p.id}`,
      schoolId: p.tenant_id,
      title: `${p.student_id ? `${names.get(p.student_id) ?? "Your child"}'s ` : ""}${lessonCount(p.lesson_count)}`,
      what: "Package",
      amount: Number(p.amount_payable),
      paidOn: p.confirmed_at ? toSgDate(p.confirmed_at) : null,
      cancelled: p.status === "cancelled",
      cancelledOn: p.cancelled_at ? toSgDate(p.cancelled_at) : null,
      reference: p.reference_number,
      invoiceId: null,
      packageId: p.id,
    }));
  return [...monthly, ...prepaid].sort((a, b) => (b.paidOn ?? "").localeCompare(a.paidOn ?? ""));
}

export function productsOf(rows: ProductRow[]): Product[] {
  return rows.map((p) => ({
    id: p.id,
    schoolId: p.tenant_id,
    name: p.name,
    count: p.lesson_count,
    rate: Number(p.rate_per_lesson),
    weeks: p.validity_weeks,
    noEnd: p.no_expiry,
    oneChild: p.single_child,
    category: p.class_categories?.name ?? null,
  }));
}

export const productTotal = (p: Product) => p.count * p.rate;
