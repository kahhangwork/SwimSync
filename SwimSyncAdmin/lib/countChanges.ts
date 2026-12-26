import type { Database } from "@/lib/database.types";

const FUNCTIONS = [
  "add_unclaimed_student",
  "approve_student_claim",
  "decline_student_claim",
  "undo_student_claim",
  "set_enrolment_start",
  "close_student_enrolment",
  "set_students_active",
  "set_parent_tenant_active",
  "student_merge_contact",
  "unlink_parent_from_student",
  "deactivate_class",
  "reactivate_class",
  "schedule_extra_lesson",
  "cancel_lesson",
  "restore_lesson",
  "book_trial",
  "cancel_trial_booking",
  "book_makeup",
  "cancel_makeup_booking",
  "mark_day_holiday",
  "unmark_day_holiday",
  "restore_day_holiday",
  "review_lesson_change",
  "confirm_individual_payment",
  "confirm_holiday_year",
  "draw_previewed_lessons",
  "record_absence_notice",
  "withdraw_absence_notice",
  "record_absence_message",
  "undo_absence_charge",
  "set_absence_charging",
  "share_progress_update",
  "dont_share_progress_update",
] as const satisfies readonly (keyof Database["public"]["Functions"])[];

const TABLES = ["attendance", "classes", "student_settlements", "parent_packages", "tenant_public_holidays"] as const satisfies readonly (keyof Database["public"]["Tables"])[];

const changing = new Set<string>([...FUNCTIONS.map((name) => `rpc/${name}`), ...TABLES]);
const listeners = new Set<() => void>();

export function onCountChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function changesACount(input: RequestInfo | URL, init?: RequestInit): boolean {
  const asked = input instanceof Request ? input : null;
  const method = (init?.method ?? asked?.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return false;
  const [path] = (asked?.url ?? String(input)).split("?");
  return changing.has(path.split("/rest/v1/")[1] ?? "");
}

export async function fetchAndAnnounce(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.ok && changesACount(input, init)) {
    const path = (input instanceof Request ? input.url : String(input)).split("?")[0];
    if (path.endsWith("/rpc/review_lesson_change")) {
      const result = await response.clone().json().catch(() => null);
      if (result?.confirmed !== true) return response;
    }
    listeners.forEach((listener) => listener());
  }
  return response;
}
