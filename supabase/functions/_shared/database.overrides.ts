
import type { Database as Generated, Json } from "./database.types.ts";

export type { Json };

export const NULLABLE_RPC_ARGS = {
  add_child_or_claim: ["p_candidate_id", "p_notes", "p_tenant_id"],
  add_unclaimed_student: [
    "p_session_date", "p_starts_on", "p_date_of_birth",
    "p_contact_name", "p_contact_phone", "p_contact_email",
  ],
  assign_class_shadow: ["p_effective_from"],
  class_coach_terms: ["p_class_ids"],
  book_makeup: ["p_home_class_id"],
  create_package_offer: ["p_student_id"],
  draw_previewed_lessons: ["p_after", "p_through"],
  end_class_shadow: ["p_effective_to"],
  has_admin_area: ["p_tenant"],
  find_roster_duplicates: ["p_tenant_id", "p_phone", "p_dob"],
  package_backlog_page: ["p_after", "p_through"],
  record_carried_over_package: ["p_student"],
  record_package_refund: ["p_note"],
  set_enrolment_start: ["p_starts_on"],
  set_parent_contact: ["p_phone"],
  set_progress_schedule: ["p_every", "p_unit"],
  set_student_date_of_birth: ["p_dob"],
  set_absence_charging: ["p_seen_id"],
  set_class_terms: ["p_effective_from", "p_location_address", "p_price_per_lesson"],
  suggest_package_start: ["p_student_id"],
} as const;

export const TRIGGER_FILLED_COLUMNS = {
  classes: ["tenant_id"],
  lesson_sessions: ["start_time", "end_time"],
  package_products: ["validity_months"],
  parent_packages: ["tenant_id", "amount_payable", "reference_number"],
  invoices: ["due_date", "reference_number", "public_token"],
} as const;

type GeneratedFns = Generated["public"]["Functions"];
type NullableArgs = typeof NULLABLE_RPC_ARGS;
type WidenKeys<A, K extends PropertyKey> = A extends unknown
  ? { [P in keyof A]: P extends K ? A[P] | null : A[P] }
  : never;
type ArgsOf<F extends keyof GeneratedFns> = F extends keyof NullableArgs
  ? NullableArgs[F] extends readonly (infer K extends PropertyKey)[]
    ? WidenKeys<GeneratedFns[F]["Args"], K>
    : GeneratedFns[F]["Args"]
  : GeneratedFns[F]["Args"];

type GeneratedTables = Generated["public"]["Tables"];
type TriggerFilled = typeof TRIGGER_FILLED_COLUMNS;
type Flatten<T> = { [K in keyof T]: T[K] };
type OptionalKeys<I, K extends PropertyKey> = Flatten<
  { [P in keyof I as P extends K ? never : P]: I[P] } & {
    [P in keyof I as P extends K ? P : never]?: I[P] | null;
  }
>;
type FilledTogether = { lesson_sessions: "start_time" | "end_time" };
type AllOrNone<I, K extends keyof I> =
  | { [P in K]-?: NonNullable<I[P]> }
  | { [P in K]?: null };
type InsertOf<T extends keyof GeneratedTables> = T extends keyof TriggerFilled
  ? T extends keyof FilledTogether
    ? Flatten<Omit<OptionalKeys<GeneratedTables[T]["Insert"], TriggerFilled[T][number]>, FilledTogether[T]>> &
        AllOrNone<GeneratedTables[T]["Insert"], FilledTogether[T] & keyof GeneratedTables[T]["Insert"]>
    : OptionalKeys<GeneratedTables[T]["Insert"], TriggerFilled[T][number]>
  : GeneratedTables[T]["Insert"];

export type Database = {
  public: {
    Tables: {
      [T in keyof GeneratedTables]: {
        [P in keyof GeneratedTables[T]]: P extends "Insert" ? InsertOf<T> : GeneratedTables[T][P];
      };
    };
    Views: Generated["public"]["Views"];
    Functions: {
      [F in keyof GeneratedFns]: {
        [P in keyof GeneratedFns[F]]: P extends "Args" ? ArgsOf<F> : GeneratedFns[F][P];
      };
    };
    Enums: Generated["public"]["Enums"];
    CompositeTypes: Generated["public"]["CompositeTypes"];
  };
};

type Public = Database["public"];
export type Tables<T extends keyof Public["Tables"]> = Public["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Public["Tables"]> = Public["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Public["Tables"]> = Public["Tables"][T]["Update"];
export type Views<V extends keyof Public["Views"]> = Public["Views"][V]["Row"];
export type Enums<E extends keyof Public["Enums"]> = Public["Enums"][E];
export type Rpc<F extends keyof Public["Functions"]> = Public["Functions"][F];

export type DataOf<F extends (...args: never[]) => PromiseLike<{ data: unknown }>> = NonNullable<
  Awaited<ReturnType<F>>["data"]
>;

export type RlsNullable<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

export type UserRole = Enums<"user_role">;

export type Assert<T extends true> = T;
export type Extends<A, B> = [A] extends [B] ? true : false;

type _NoWidenArgs = Assert<string extends NullableArgs[keyof NullableArgs][number] ? false : true>;
type _NoWidenFilled = Assert<string extends TriggerFilled[keyof TriggerFilled][number] ? false : true>;

export function fromJson<T>(value: Json, _source: string): T {
  return value as unknown as T; // g6-exempt: fromJson
}
