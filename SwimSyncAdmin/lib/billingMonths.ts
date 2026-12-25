
import { fromJson, type Tables } from "@/lib/database.overrides";
import type { StatusTone } from "@/lib/statusTone";

export type BillingPeriod = {
  billing_month: string;
  completed_at: string;
};

export type RunBlockingLesson = {
  class_id: string;
  class_title: string;
  session_date: string;
  unmarked_student_count: number;
};

export type RunUnclaimedStudent = {
  student_id: string;
  student_name: string | null;
  lessons: number;
  earliest_session_date: string;
  latest_session_date: string;
};

export type BillingRun = {
  id: string;
  billing_month: string;
  ran_at: string;
  ran_by_name: string | null;
  mode: string | null;
  status: string;
  sealed: boolean;
  invoices_created: number;
  unclaimed_billable: number | null;
  earlier_unbilled_month: string | null;
  blocking: RunBlockingLesson[] | null;
  unclaimed_students: RunUnclaimedStudent[] | null;
  message: string | null;
  error: string | null;
};

export type MonthState = "closed" | "open" | "not_billed" | "not_run" | "package_funded";

export type MonthFunding = {
  billing_month: string;
  drawn_lessons: number;
  waiting_lessons: number;
  unmarked_lessons: number | null;
};

export const PACKAGE_FUNDED_REASON =
  "All package-funded. Generate to close it for Accounting (optional).";
export const PACKAGE_FUNDED_LOCKS_REASON =
  "All package-funded. Generate to close this month and lock its answers.";

export function isPackageFunded(f: MonthFunding | undefined): boolean {
  if (!f) return false;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const drawn = n(f.drawn_lessons);
  const waiting = n(f.waiting_lessons);
  const unmarked = n(f.unmarked_lessons);
  if (drawn === null || waiting === null || unmarked === null) return false;
  return drawn >= 1 && waiting === 0 && unmarked === 0;
}

export type BillingMonthRow = {
  month: string;
  state: MonthState;
  needsAttention: boolean;
  reason: string | null;
  period: BillingPeriod | null;
  recentRuns: BillingRun[];
};

export const CLOSED_CAP = 3;
export const RECENT_RUNS = 5;

const INCOMPLETE = "incomplete_attendance";
const EARLIER = "earlier_month_unbilled";
const NOTHING = "nothing_to_bill";
export const UNPRICED = "class_without_price";
export const UNPRICED_FALLBACK = "A class is still priced S$0. Press Generate to see which.";
export const WRITE_FAILED = "invoice_write_failed";
export const WRITE_FAILED_FALLBACK = "Some invoices could not be saved. Press Generate again.";
const ERROR = "error";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

export function monthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const i = Number(m[2]) - 1;
  return i >= 0 && i < 12 ? `${MONTHS[i]} ${m[1]}` : ym;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function reasonFor(run: BillingRun): string {
  if (run.sealed) return "Reopened after sealing — generate again";
  if (run.status === ERROR) {
    return `Last run failed: ${run.error ?? "unknown error"}`;
  }
  if (run.status === INCOMPLETE) {
    const n = run.blocking?.length ?? 0;
    return `${n} ${plural(n, "lesson has", "lessons have")} unmarked attendance`;
  }
  if (run.status === WRITE_FAILED) {
    return run.message ?? WRITE_FAILED_FALLBACK;
  }
  if (run.status === UNPRICED) return run.message ?? UNPRICED_FALLBACK;
  if ((run.unclaimed_billable ?? 0) > 0) {
    const n = run.unclaimed_billable!;
    return `${n} ${plural(n, "lesson has", "lessons have")} no parent to bill`;
  }
  if (run.status === EARLIER && run.earlier_unbilled_month) {
    return `Bill ${monthLabel(run.earlier_unbilled_month)} first`;
  }
  if (run.status === NOTHING) return "No lessons recorded for this month yet";
  return run.status;
}

const PRE_FEATURE_REASON =
  "Reason not recorded (last run was before 22 Sept 2026) — generate again to see why";

export type DeriveInput = {
  periods: BillingPeriod[];
  runs: BillingRun[];
  invoiceMonths: string[];
  latestBillableMonth: string;
  todaySg: string;
  runDay: number;
  funding?: MonthFunding[];
  everCharged?: boolean;
};

export function deriveBillingMonths(input: DeriveInput): BillingMonthRow[] {
  const { periods, invoiceMonths, latestBillableMonth, todaySg, runDay } = input;
  const billable = (m: string) => m <= latestBillableMonth;

  const periodBy = new Map(periods.map((p) => [p.billing_month, p]));
  const runsBy = new Map<string, BillingRun[]>();
  for (const r of [...input.runs].sort((a, b) => b.ran_at.localeCompare(a.ran_at))) {
    const list = runsBy.get(r.billing_month) ?? [];
    list.push(r);
    runsBy.set(r.billing_month, list);
  }
  const invoiced = new Set(invoiceMonths);
  const fundingBy = new Map((input.funding ?? []).map((f) => [f.billing_month, f]));

  const blockers = new Map<string, string>();
  for (const [month, list] of runsBy) {
    const latest = list[0];
    if (periodBy.has(month)) continue;
    if (latest.status === EARLIER && latest.earlier_unbilled_month) {
      blockers.set(latest.earlier_unbilled_month, month);
    }
  }

  const months = new Set<string>([
    ...periodBy.keys(),
    ...runsBy.keys(),
    ...invoiced,
    ...blockers.keys(),
    latestBillableMonth,
  ]);

  const day = Number(todaySg.slice(8, 10));
  const pastRunDay = Number.isFinite(day) && day >= runDay;

  return [...months]
    .filter((m) => /^\d{4}-\d{2}$/.test(m) && billable(m))
    .sort((a, b) => b.localeCompare(a))
    .flatMap((month): BillingMonthRow[] => {
      const period = periodBy.get(month) ?? null;
      const runs = runsBy.get(month) ?? [];
      const recentRuns = runs.slice(0, RECENT_RUNS);
      const base = { month, period, recentRuns };

      if (period) {
        return [{ ...base, state: "closed", needsAttention: false, reason: null }];
      }
      if (isPackageFunded(fundingBy.get(month))) {
        return [{
          ...base, state: "package_funded", needsAttention: false,
          reason: input.everCharged ? PACKAGE_FUNDED_LOCKS_REASON : PACKAGE_FUNDED_REASON,
        }];
      }
      if (runs.length) {
        return [{ ...base, state: "open", needsAttention: true, reason: reasonFor(runs[0]) }];
      }
      if (invoiced.has(month)) {
        return [{ ...base, state: "open", needsAttention: true, reason: PRE_FEATURE_REASON }];
      }
      const blocked = blockers.get(month);
      if (blocked) {
        return [{
          ...base, state: "not_billed", needsAttention: true,
          reason: `Not billed yet — ${monthLabel(blocked)} cannot be billed until it is`,
        }];
      }
      if (month === latestBillableMonth) {
        return pastRunDay
          ? [{ ...base, state: "not_billed", needsAttention: true, reason: null }]
          : [{ ...base, state: "not_run", needsAttention: false, reason: null }];
      }
      return [];
    });
}

export function visibleMonths(
  rows: BillingMonthRow[],
  showAll = false
): { visible: BillingMonthRow[]; hiddenCount: number } {
  if (showAll) return { visible: rows, hiddenCount: 0 };
  let closedShown = 0;
  const visible = rows.filter((r) => {
    if (r.state !== "closed" && r.state !== "package_funded") return true;
    closedShown += 1;
    return closedShown <= CLOSED_CAP;
  });
  return { visible, hiddenCount: rows.length - visible.length };
}

export function stillUnclaimed(
  students: RunUnclaimedStudent[] | null,
  claimedIds: ReadonlySet<string>,
  settledThrough: ReadonlyMap<string, string> = new Map()
): RunUnclaimedStudent[] {
  return (students ?? []).filter((s) => {
    if (claimedIds.has(s.student_id)) return false;
    const through = settledThrough.get(s.student_id);
    return !(through && through >= s.latest_session_date);
  });
}


export function monthsBefore(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const idx = y * 12 + (m - 1) - n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

export function runDayOf(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.min(28, n) : 7;
}

export const INVOICE_MONTH_WINDOW = 24;

export type BillingRunSelectRow = Pick<
  Tables<"billing_runs">,
  | "id" | "billing_month" | "ran_at" | "mode" | "status" | "sealed" | "invoices_created"
  | "unclaimed_billable" | "earlier_unbilled_month" | "blocking" | "unclaimed_students" | "message" | "error"
> & { profiles?: { full_name: string } | null };

export function mapBillingRun(r: BillingRunSelectRow): BillingRun {
  return {
    id: r.id,
    billing_month: r.billing_month,
    ran_at: r.ran_at,
    ran_by_name: r.profiles?.full_name ?? null,
    mode: r.mode ?? null,
    status: r.status,
    sealed: r.sealed === true,
    invoices_created: r.invoices_created ?? 0,
    unclaimed_billable: r.unclaimed_billable ?? null,
    earlier_unbilled_month: r.earlier_unbilled_month ?? null,
    blocking: fromJson<RunBlockingLesson[] | null>(r.blocking, "billing_runs.blocking") ?? null,
    unclaimed_students:
      fromJson<RunUnclaimedStudent[] | null>(r.unclaimed_students, "billing_runs.unclaimed_students") ?? null,
    message: r.message ?? null,
    error: r.error ?? null,
  };
}

export function attentionSummary(rows: BillingMonthRow[]): string | null {
  const due = rows.filter((r) => r.needsAttention);
  if (!due.length) return null;
  const first = due[due.length - 1];
  const head =
    first.state === "open"
      ? `${monthLabel(first.month)} is still open — ${first.reason}`
      : `${monthLabel(first.month)} has not been billed yet`;
  return due.length > 1 ? `${head} (+${due.length - 1} more)` : head;
}

export function monthTone(row: BillingMonthRow): StatusTone {
  switch (row.state) {
    case "closed":
    case "package_funded":
      return "success";
    case "not_run":
      return "neutral";
    case "not_billed":
      return "warning";
    case "open": {
      const run = row.recentRuns[0];
      if (!run || run.sealed) return "warning";
      if (run.status === ERROR || run.status === INCOMPLETE || run.status === WRITE_FAILED || run.status === UNPRICED) return "danger";
      if ((run.unclaimed_billable ?? 0) > 0) return "danger";
      if (run.status === EARLIER && run.earlier_unbilled_month) return "danger";
      return "warning";
    }
  }
}

export function formatRunStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
