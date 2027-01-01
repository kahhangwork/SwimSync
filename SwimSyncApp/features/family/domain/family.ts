import { summariseSkillProgress } from "@/lib/skillProgress";
import { addDays } from "@/lib/scheduleWeek";
import { formatSgd } from "@/lib/money";
import { onSaleNow } from "@/lib/onSale";
import { everyPackageDiscounted, invoicesDiscounted } from "@/lib/referralPromise";
import type { Child, Family, School } from "../types";
import type {
  ClaimRow, CreditRow, HolidayRow, InvoiceRow, MakeupRow, NoticeRow, PackageRow, ParentRow, PastRow, ProductRow,
  ProgressRow, RewardRow, ScaleRow, SchoolRow, SessionRow, StudentRow, TermsRow, TrialRow,
} from "../dao/family.repo";
import type { ClassPriceRow, LessonCoachRow, LiveBalanceRow } from "../dao/family.rpc";
import { callName, shortNames } from "./format";
import { classesOf, firstDay, hasHadLessonDay, lastDay, pastLessons, undecidedShares, unmarkedLessons, withCosts, type Prices } from "./lessons";
import { billsOf, creditsOf, invoicesOf, issuedName, packsOf, paymentsOf, productsOf } from "./money";

export type FamilyRows = {
  parent: ParentRow;
  schools: SchoolRow[];
  trials: TrialRow[];
  makeups: MakeupRow[];
  notices: NoticeRow[];
  holidays: HolidayRow[];
  sessions: SessionRow[];
  past: PastRow[];
  coaches: LessonCoachRow[];
  prices: ClassPriceRow[];
  pastLimit: number;
  scales: ScaleRow[];
  progress: ProgressRow[];
  claims: ClaimRow[];
  invoices: InvoiceRow[];
  packages: PackageRow[];
  balances: LiveBalanceRow[];
  products: ProductRow[];
  terms: TermsRow[] | null;
  credits: CreditRow[];
  rewards: RewardRow[] | null;
};

export const studentsOf = (parent: ParentRow): StudentRow[] =>
  parent.parent_students.flatMap((l) => (l.students ? [l.students] : []));

function offOf(type: string | null, value: number | null): string | null {
  if (!type || !value) return null;
  return type === "percent" ? `${Number(value)}% off` : `${formatSgd(value)} off`;
}

const chargesAt = (terms: TermsRow[] | null, tenantId: string): boolean | null =>
  terms && terms.find((t) => t.tenant_id === tenantId)?.enabled === true;

function schoolsOf(rows: SchoolRow[], parent: ParentRow, rewards: RewardRow[] | null, products: ProductRow[], terms: TermsRow[] | null, now: number, named: ReadonlySet<string>): School[] {
  const missHours = (tenantId: string, latestOnly: boolean) => {
    if (!terms) return "unread" as const;
    const found = terms.find((t) => t.tenant_id === tenantId && (latestOnly || t.enabled));
    return found?.enabled ? found.notice_hours : null;
  };
  const credit = new Map(parent.parent_tenant_balances.map((b) => [b.tenant_id, Number(b.credit_balance)]));
  const everyPackage = (r: SchoolRow) =>
    products.every(
      (p) =>
        p.tenant_id !== r.tenant_id ||
        (p.no_expiry && !chargesAt(terms, r.tenant_id)) ||
        p.referral_discount_type === null ||
        (p.referral_discount_type === r.tenants?.referral_discount_type && Number(p.referral_discount_value) === Number(r.tenants.referral_discount_value))
    );
  const promised = (r: SchoolRow) => {
    const onSale = onSaleNow(products.filter((p) => p.tenant_id === r.tenant_id), chargesAt(terms, r.tenant_id));
    return onSale !== null && everyPackageDiscounted(r.tenants, onSale);
  };
  const whatYouGet = (r: SchoolRow) => {
    if (!r.tenants || (promised(r) && !everyPackage(r))) return null;
    const parts = [
      promised(r) ? `${offOf(r.tenants.referral_discount_type, r.tenants.referral_discount_value)} a package` : "",
      invoicesDiscounted(r.tenants) ? `${offOf(r.tenants.referral_invoice_discount_type, r.tenants.referral_invoice_discount_value)} a monthly invoice` : "",
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" or ") : null;
  };
  const kept = rows.filter((r) => r.is_active || (credit.get(r.tenant_id) ?? 0) > 0 || named.has(r.tenant_id));
  return kept.map((r) => ({
    id: r.tenant_id,
    active: r.is_active,
    name: r.tenants?.display_name ?? "Your school",
    phone: r.tenants?.contact_phone ?? null,
    credit: credit.get(r.tenant_id) ?? 0,
    missHours: missHours(r.tenant_id, true),
    lastMissHours: missHours(r.tenant_id, false),
    referral:
      r.is_active && r.referral_code && !r.referral_code_disabled_at
        ? {
            code: r.referral_code,
            discount: promised(r) || invoicesDiscounted(r.tenants),
            onInvoices: invoicesDiscounted(r.tenants),
            off: whatYouGet(r),
            rewards: !r.tenants?.referral_enabled ? 0 : !rewards ? null : rewards.filter((w) => w.tenant_id === r.tenant_id && (!w.expires_at || Date.parse(w.expires_at) > now)).length,
          }
        : null,
  }));
}

function childrenOf(rows: FamilyRows, names: Map<string, string>, prices: Prices, today: string): Child[] {
  return studentsOf(rows.parent)
    .map((s) => {
      const level = s.tenant_levels;
      const summary = summariseSkillProgress(
        level?.tenant_level_skills ?? [],
        rows.progress.filter((p) => p.student_id === s.id),
        rows.scales.filter((g) => g.tenant_id === s.tenant_id)
      );
      return {
        id: s.id,
        name: names.get(s.id) ?? s.full_name,
        fullName: s.full_name,
        schoolId: s.tenant_id,
        dob: s.date_of_birth,
        active: s.is_active,
        hasHadLessonDay: hasHadLessonDay(s, today),
        classes: s.is_active ? classesOf(s, prices) : [],
        level: level ? { label: level.label, note: level.note, skills: summary.skills, done: summary.doneCount } : null,
      };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.fullName.localeCompare(b.fullName));
}

export function familyOf(rows: FamilyRows, today: string, nowMins: number, parentName: string, billing: Family["billing"] = "legacy"): Family {
  const students = studentsOf(rows.parent);
  const onSale = rows.products.filter((p) => !p.no_expiry || chargesAt(rows.terms, p.tenant_id));
  const names = shortNames(students, parentName);
  const packs = packsOf(rows.packages, rows.balances, names);
  const prices = new Map(rows.prices.map((p) => [p.class_id, Number(p.price_per_lesson)]));
  const past = pastLessons(rows.past, names, new Map(rows.coaches.map((c) => [c.lesson_session_id, c.coach_name])));
  const pastCut = rows.past.length >= rows.pastLimit;
  const marked = new Set(rows.past.flatMap((s) => s.attendance.map((a) => `${a.student_id}:${s.class_id}:${s.session_date}`)));
  const oldest = pastCut ? addDays(rows.past[rows.past.length - 1].session_date, 1) : "";
  const from = [firstDay(today), oldest].sort()[1];
  const unmarked = unmarkedLessons({
    ...rows, holidays: billing === "active" ? [] : rows.holidays,
    students, names, prices, marked, from: from < today ? from : today, today, nowMins,
  });
  const mayPayInOrder = (schoolId: string) => !rows.terms || rows.terms.some((t) => t.tenant_id === schoolId && t.enabled);
  const upcoming = billing === "legacy" ? undecidedShares(withCosts(unmarked, packs, lastDay(today)), packs, mayPayInOrder).filter((l) => !l.over) : unmarked;
  const billed = issuedName(students, names);
  const credits = creditsOf(rows.credits, billed);
  const invoices = invoicesOf(rows.invoices, credits, billed, today);
  return {
    parentId: rows.parent.id,
    billing,
    parentCalled: callName(parentName, students.map((s) => s.full_name)),
    today,
    schools: schoolsOf(rows.schools, rows.parent, rows.rewards, rows.products, rows.terms, Date.parse(`${today}T00:00:00+08:00`) + nowMins * 60000, new Set([...rows.invoices, ...rows.packages].map((b) => b.tenant_id))),
    children: childrenOf(rows, names, prices, today),
    upcoming,
    past,
    pastCut,
    bills: billsOf(rows.invoices, invoices, rows.packages, names),
    invoices,
    packs,
    payments: paymentsOf(invoices, rows.packages, names),
    credits: credits.filter((c) => c.left > 0),
    products: productsOf(onSale.filter((p) => rows.schools.some((s) => s.is_active && s.tenant_id === p.tenant_id))),
    claims: rows.claims.map((c) => ({ id: c.id, name: c.claimed_name, status: c.status, createdAt: c.created_at })),
  };
}

export const schoolOf = (f: Family, id: string): School | undefined => f.schools.find((s) => s.id === id);
