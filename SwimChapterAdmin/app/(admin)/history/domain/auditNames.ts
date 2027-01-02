import { longDay } from "@/lib/longDay";
import { UUID } from "../constants";
import type { AuditNames, AuditRow, NameIds, NameTable } from "../types";

const FIELD_TABLE = new Map<string, NameTable>([
  ["student_id", "students"],
  ["survivor_id", "students"],
  ["duplicate_id", "students"],
  ["students", "students"],
  ["class_id", "classes"],
  ["classes", "classes"],
  ["home_class_id", "classes"],
  ["removed_from_class_id", "classes"],
  ["classes_reassigned", "classes"],
  ["coach_id", "coaches"],
  ["paid_coach_id", "coaches"],
  ["replacement_coach_id", "coaches"],
  ["parent_id", "parents"],
  ["created_by", "profiles"],
  ["owner_profile_id", "profiles"],
  ["level_id", "tenant_levels"],
  ["location_id", "locations"],
  ["category_id", "class_categories"],
  ["admin_role_id", "tenant_roles"],
  ["tenant_id", "tenants"],
]);

const SUBJECT_TABLE = new Map<string, NameTable>([
  ["Student", "students"],
  ["Class", "classes"],
  ["Coach", "coaches"],
  ["Profile", "profiles"],
  ["ParentTenant", "parents"],
  ["Tenant", "tenants"],
  ["TenantRole", "tenant_roles"],
]);

function mapIds(field: string, value: unknown, replace: (table: NameTable, id: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => mapIds(field, item, replace));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapIds(key, item, replace)]));
  }
  const table = FIELD_TABLE.get(field);
  return table && typeof value === "string" && UUID.test(value) ? replace(table, value) : value;
}

export function nameIds(rows: AuditRow[]): NameIds {
  const found = new Map<NameTable, Set<string>>();
  const add = (table: NameTable, id: string) => {
    found.set(table, (found.get(table) ?? new Set()).add(id));
    return id;
  };
  for (const row of rows) {
    const table = SUBJECT_TABLE.get(row.entity_type);
    if (table && UUID.test(row.entity_id)) add(table, row.entity_id);
    mapIds("", row.old_value, add);
    mapIds("", row.new_value, add);
  }
  return Object.fromEntries([...found].map(([table, ids]) => [table, [...ids]]));
}

export function withNames(field: string, value: unknown, names: AuditNames): unknown {
  return mapIds(field, value, (table, id) => names[table]?.get(id) ?? id);
}

const spaced = (name: string) => name.trim().replace(/\s+/g, " ");

export function distinctNames(names: AuditNames): AuditNames {
  return Object.fromEntries(Object.entries(names).map(([table, byId]) => {
    const uses = new Map<string, number>();
    for (const name of byId.values()) uses.set(spaced(name), (uses.get(spaced(name)) ?? 0) + 1);
    return [table, new Map([...byId].map(([id, name]) => [id, uses.get(spaced(name)) === 1 ? name : `${name} (${id})`]))];
  }));
}

export const LESSON_FIELDS = ["class_id", "class_title", "session_date"];

export function substituteLesson(row: AuditRow, names: AuditNames): string | undefined {
  if (!row.action.startsWith("substitute_")) return undefined;
  const lesson = (row.new_value ?? row.old_value) as Record<string, unknown> | null;
  const [id, title, date] = LESSON_FIELDS.map((field) => lesson?.[field]);
  if (typeof id !== "string" || typeof title !== "string" || typeof date !== "string") return undefined;
  return `${names.classes?.get(id) ?? title}, ${longDay(date)}`;
}

export function subjectName(row: AuditRow, names: AuditNames): string | undefined {
  const table = SUBJECT_TABLE.get(row.entity_type);
  return table && names[table]?.get(row.entity_id);
}
