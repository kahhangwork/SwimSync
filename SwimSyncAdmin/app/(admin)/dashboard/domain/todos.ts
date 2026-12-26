import type { Todo, TodoArea, TodoKey, TodoList, Waiting } from "../types";

type Rule = Omit<Todo, "key" | "count" | "title" | "detail"> & {
  key: Exclude<TodoKey, "billing">;
  area: TodoArea;
  one: string;
  many: string;
  detail: string;
};

const RULES: readonly Rule[] = [
  { key: "coverage", area: "packages", tone: "danger", one: "Family without package coverage", many: "Families without package coverage", detail: "No package covers the next lesson", action: "Follow up", href: "/packages" },
  { key: "unmarked", area: "operations", tone: "danger", one: "Lesson needs marking", many: "Lessons need marking", detail: "The month can't be billed until they're marked", action: "Mark", href: "/lessons?mode=needs" },
  { key: "overdue", area: "billing", tone: "danger", one: "Invoice overdue", many: "Invoices overdue", detail: "", action: "Remind", href: "/invoices?status=overdue" },
  { key: "claimed", area: "billing", tone: "info", one: "Invoice a parent says is paid", many: "Invoices parents say are paid", detail: "", action: "Check", href: "/invoices?status=claimed" },
  { key: "claimedPackages", area: "packages", tone: "info", one: "Package a parent says is paid", many: "Packages parents say are paid", detail: "", action: "Check", href: "/packages" },
  { key: "claims", area: "operations", tone: "info", one: "Parent request", many: "Parent requests", detail: "Is this the child already on your list?", action: "Review", href: "/claims" },
  { key: "unassigned", area: "operations", tone: "warning", one: "Child with no class", many: "Children with no class", detail: "", action: "Assign", href: "/unassigned" },
  { key: "packages", area: "packages", tone: "warning", one: "Package running low", many: "Packages running low", detail: "Few lessons left, or expiring soon", action: "Offer renewal", href: "/packages" },
  { key: "misses", area: "operations", tone: "warning", one: "Child missed 2 lessons in a row", many: "Children missed 2 lessons in a row", detail: "", action: "See", href: "/students?missed=2" },
  { key: "holidays", area: "operations", tone: "info", one: "Review school holidays", many: "Review school holidays", detail: "", action: "Review", href: "/holidays" },
  { key: "progress", area: "operations", tone: "info", one: "Progress update to check", many: "Progress updates to check", detail: "Parents see nothing until you share", action: "Review", href: "/progress" },
];

const CHECKED: Record<TodoKey, string> = {
  coverage: "package coverage",
  holidays: "holiday review",
  unmarked: "lessons",
  billing: "billing months",
  overdue: "overdue invoices",
  claimed: "payments",
  claimedPackages: "package payments",
  claims: "parent requests",
  unassigned: "children with no class",
  packages: "packages",
  misses: "missed lessons",
  progress: "progress updates",
};

export function nameList({ count, names }: NonNullable<Waiting>): string {
  const more = count - names.length;
  return [...new Set(names)].join(", ") + (more > 0 ? ` and ${more} more` : "");
}

export type TodoInput = {
  waiting: Partial<Record<Rule["key"], Waiting>>;
  billing: { summary: string | null; failed: boolean };
  allowed: (area: TodoArea) => boolean;
  checking?: readonly Rule["key"][];
};

export function buildTodos({ waiting, billing, allowed, checking: pending = [] }: TodoInput): TodoList {
  const todos: Todo[] = [];
  const unchecked: string[] = [];
  const checking: string[] = [];
  for (const r of RULES) {
    if ((r.key === "coverage" || r.key === "holidays") && !(r.key in waiting)) continue;
    if (allowed(r.area)) {
      const w = waiting[r.key] ?? null;
      if (pending.includes(r.key)) checking.push(CHECKED[r.key]);
      else if (w === null) unchecked.push(CHECKED[r.key]);
      if (w !== null && w.count > 0) {
        todos.push({
          key: r.key,
          count: w.count,
          title: w.count === 1 ? r.one : r.many,
          detail: r.detail || nameList(w),
          tone: r.tone,
          action: r.action,
          href: r.href,
        });
      }
    }
    if (r.key === "unmarked" && allowed("billing")) {
      if (billing.failed) unchecked.push(CHECKED.billing);
      else if (billing.summary) {
        todos.push({ key: "billing", count: null, title: "Billing needs you", detail: billing.summary, tone: "warning", action: "Open", href: "/invoices" });
      }
    }
  }
  return { todos, unchecked, checking };
}

export function countLowPackages(rows: Iterable<{ low: boolean; packageId: string | null; parentId: string }>): number {
  const low = new Set<string>();
  for (const r of rows) if (r.low) low.add(r.packageId ?? r.parentId);
  return low.size;
}
