import { classLabel, readHolidayClasses } from "./holidayClasses";

export type ReviewAction = "sale" | "carry" | "activate" | "extend" | "reassign" | "reconcile"
  | "waive" | "reverse" | "correct" | "confirm_family" | "void" | "restore";
export type ReviewArgs = Record<string, string | string[] | number | boolean | null>;
export type ReviewResult = { confirmed: boolean; packageId: string | null; error: string | null; code: string | null };

export const reviewTitles: Record<ReviewAction, string> = {
  sale: "Sell package", carry: "Record carried-over package", activate: "Activate package",
  extend: "Extend package", reassign: "Change child", reconcile: "Reallocate open lessons",
  waive: "Waive lesson charge", reverse: "Reverse waiver", correct: "Correct attendance",
  confirm_family: "Confirm family", void: "Void lessons", restore: "Restore lessons",
};

type Item = Record<string, unknown>;
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("The billing review is incomplete. Reload before making a change.");
}
function item(value: unknown): Item {
  check(value && typeof value === "object" && !Array.isArray(value));
  return value as Item;
}
function label(value: unknown) {
  check(typeof value === "string" && value.trim());
  return value;
}
function number(value: unknown) {
  check(typeof value === "number" && Number.isFinite(value));
  return value;
}
function money(value: unknown) {
  return `S$${number(value).toFixed(2)}`;
}

const funding = new Map([
  ["invoice", "Individual charge"], ["reported_late", "Recorded after billing"], ["unclaimed", "No linked family"],
  ["invoiced", "Already billed"], ["settled", "Settled separately"], ["free", "No charge"],
  ["closed", "Closed month"], ["waived", "Waived"], ["funded", "Package credit"], ["unresolved", "Needs review"],
]);

export function packageChildren(raw: unknown): string[] {
  const { changes } = item(raw);
  check(Array.isArray(changes));
  const ids = new Set<string>();
  for (const pair of changes) {
    for (const side of [pair.before, pair.after]) {
      if (side?.kind === "package" && side.student_id !== null) ids.add(label(side.student_id));
    }
  }
  return Array.from(ids);
}

function describe(value: Item, names: ReadonlyMap<string, string>) {
  if (value.kind === "closure") {
    return {
      label: [label(value.title), label(value.session_date), label(value.start_time).slice(0, 5), label(value.class_id).slice(-8)].join(" · "),
      detail: "Closed for the holiday · No attendance marks",
    };
  }
  const family = value.family === null && value.kind === "lesson" ? "No local family" : label(value.family);
  switch (value.kind) {
    case "lesson": {
      const source = funding.get(label(value.disposition));
      check(source && typeof value.waived === "boolean");
      if (["invoice", "reported_late", "unclaimed"].includes(label(value.disposition))) check(number(value.amount) > 0);
      const credit = number(value.issued_credit);
      const pack = value.package ? " · " + label(value.package).slice(0, 8) : "";
      return {
        label: [family, value.child === "Former student" ? "Former student " + label(value.student_id).slice(-8) : label(value.child), label(value.title), label(value.session_date), label(value.start_time).slice(0, 5)].join(" · "),
        detail: [
          label(value.status).replaceAll("_", " "), source + pack, money(value.amount),
          value.waived && value.disposition !== "waived" ? "Waived" : "",
          credit ? "Credit issued " + money(credit) : "",
        ].filter(Boolean).join(" · "),
      };
    }
    case "invoice":
      return {
        label: family + " · Projected invoice · " + label(value.billing_month).slice(0, 7),
        detail: [
          "Lessons " + money(value.gross), "Discount " + money(value.discount),
          "Credit " + money(value.credit), "Debit " + money(value.debit), "Due " + money(value.due),
        ].join(" · "),
      };
    case "package":
      check(value.student_id === null || label(value.student_id));
      check(value.expires_on === null || label(value.expires_on));
      check(value.start_date === null || label(value.start_date));
      check(value.payable === null || number(value.payable) >= 0);
      check(value.discount === null || number(value.discount) >= 0);
      check(number(value.remaining) >= 0 && Number.isInteger(value.remaining) && number(value.rate) > 0);
      return {
        label: family + " · " + label(value.name) + " · " + label(value.package).slice(0, 8),
        detail: [
          label(value.status), number(value.remaining) + " credits left", money(value.rate) + " each",
          value.start_date ? "From " + label(value.start_date) : "Pending start",
          value.expires_on ? "Until " + label(value.expires_on) : "No end date",
          value.student_id ? (names.get(label(value.student_id)) ?? "Former student") + " · " + label(value.student_id).slice(-8) : "Shared",
          value.payable == null ? "" : "Payable " + money(value.payable),
          value.discount ? "Discount " + money(value.discount) : "",
        ].filter(Boolean).join(" · "),
      };
    case "balance":
      return {
        label: family + " · Family balance",
        detail: "Credit " + money(value.credit) + " · Debit " + money(value.debit),
      };
    default:
      throw new Error("Unknown change");
  }
}

export function readReview(raw: unknown, names: ReadonlyMap<string, string> = new Map(), selected?: string[], action?: ReviewAction) {
  const result = item(raw);
  const proof = label(result.proof);
  check(/^[a-f0-9]{64}$/.test(proof) && result.confirmed === false && result.package_id === null);
  check(Array.isArray(result.recorded_by) && Array.isArray(result.changes));
  const classes = result.classes == null ? [] : readHolidayClasses(result.classes);
  if (selected) {
    check(selected.length && classes.length === selected.length && classes.every(row => selected.includes(row.id)));
  } else check(!classes.length);
  const rows = result.changes.map((change: unknown) => {
    const pair = item(change);
    const a = pair.before === null ? null : item(pair.before);
    const b = pair.after === null ? null : item(pair.after);
    check((a || b) && (!a || !b || a.kind === b.kind));
    const before = a && describe(a, names);
    const after = b && describe(b, names);
    return {
      label: Array.from(new Set([before?.label, after?.label].filter(Boolean))).join(" → "),
      before: before?.detail ?? (b?.kind === "closure" ? "Open" : "None"),
      after: after?.detail ?? (a?.kind !== "closure" ? "None"
        : action === "void" ? "Closed for the holiday · Holiday marks added" : "Open"),
    };
  });
  const ordered = [...classes].sort((a, b) => a.starts.localeCompare(b.starts) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { proof, rows, classes: ordered.map(classLabel), recorded: result.recorded_by.map(label) };
}
