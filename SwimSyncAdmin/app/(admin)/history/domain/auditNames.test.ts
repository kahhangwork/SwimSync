import { describe, expect, it } from "vitest";
import type { AuditRow } from "../types";
import { diffSnapshots } from "./auditDiff";
import { distinctNames, nameIds, subjectName, withNames } from "./auditNames";

const uuid = (n: number) => `16950000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const entry = (over: Partial<AuditRow>): AuditRow => ({
  id: uuid(900), created_at: "2026-12-19T13:04:00Z", actor_id: null, actor_name: null, action: "edit",
  entity_type: "lesson_session", entity_id: uuid(901), old_value: null, new_value: null, ...over,
});

describe("nameIds", () => {
  it.each([
    ["students", ["student_id", "survivor_id", "duplicate_id", "students"]],
    ["classes", ["class_id", "home_class_id", "removed_from_class_id", "classes_reassigned"]],
    ["coaches", ["coach_id", "paid_coach_id", "replacement_coach_id"]],
    ["parents", ["parent_id"]],
    ["profiles", ["created_by", "owner_profile_id"]],
    ["tenant_levels", ["level_id"]],
    ["locations", ["location_id"]],
    ["class_categories", ["category_id"]],
    ["tenant_roles", ["admin_role_id"]],
    ["tenants", ["tenant_id"]],
  ])("reads %s for %j", (table, fields) => {
    for (const field of fields) {
      expect(nameIds([entry({ new_value: { [field]: uuid(1) } })])).toEqual({ [table]: [uuid(1)] });
    }
  });

  it.each([
    ["Student", "students"], ["Class", "classes"], ["Coach", "coaches"], ["Profile", "profiles"],
    ["ParentTenant", "parents"], ["Tenant", "tenants"], ["TenantRole", "tenant_roles"],
  ])("reads the subject of a %s entry from %s", (entity_type, table) => {
    expect(nameIds([entry({ entity_type, entity_id: uuid(2) })])).toEqual({ [table]: [uuid(2)] });
  });

  it("finds nested and listed ids on both sides, each once", () => {
    const rows = [
      entry({
        old_value: { class: { coach_id: uuid(1), location_id: uuid(2) } },
        new_value: { class: { coach_id: uuid(3) }, students: [uuid(4), uuid(5)] },
      }),
      entry({ new_value: { student_id: uuid(4), coach_id: uuid(1) } }),
    ];
    expect(nameIds(rows)).toEqual({
      coaches: [uuid(1), uuid(3)], locations: [uuid(2)], students: [uuid(4), uuid(5)],
    });
  });

  it("skips ids without a name, text that is not an id, and ids in other fields", () => {
    expect(nameIds([entry({
      new_value: {
        id: uuid(1), booking_id: uuid(2), claim_id: uuid(3), refund_id: uuid(4), constructor: uuid(5), note: uuid(6),
        class_id: "Seahorses", students: ["Emma", 4, null], coach_id: null, level_id: `${uuid(7)},id.neq.x`,
      },
    })])).toEqual({});
  });
});

describe("withNames", () => {
  const names = {
    students: new Map([[uuid(1), "Emma Ong"], [uuid(2), "Ben Ong"]]),
    classes: new Map([[uuid(1), "Seahorses"]]),
  };

  it("reads the same id as a student or a class by its field", () => {
    expect(withNames("student_id", uuid(1), names)).toBe("Emma Ong");
    expect(withNames("class_id", uuid(1), names)).toBe("Seahorses");
  });

  it("names nested and listed ids, and keeps the ones it cannot read", () => {
    expect(withNames("class", { id: uuid(1), capacity: 6, students: [uuid(1), uuid(9)], class_id: uuid(1) }, names))
      .toEqual({ id: uuid(1), capacity: 6, students: ["Emma Ong", uuid(9)], class_id: "Seahorses" });
  });

  it.each([["student_id", uuid(9)], ["level_id", uuid(1)], ["id", uuid(1)], ["constructor", uuid(1)],
    ["student_id", "Emma"], ["student_id", null], ["student_id", undefined], ["student_id", 4]])(
    "keeps %s %j", (field, value) => expect(withNames(field, value, names)).toBe(value)
  );

  it("two people with one name are still a change", () => {
    const same = { students: new Map([[uuid(1), "Emma Ong"], [uuid(2), "Emma Ong"]]) };
    const { changes } = diffSnapshots({ student_id: uuid(1) }, { student_id: uuid(2) });
    expect(changes.map((c) => [withNames(c.field, c.from, same), withNames(c.field, c.to, same)]))
      .toEqual([["Emma Ong", "Emma Ong"]]);
  });
});

describe("subjectName", () => {
  const names = { parents: new Map([[uuid(1), "Mei Ong"]]) };

  it("names a readable subject only", () => {
    expect(subjectName(entry({ entity_type: "ParentTenant", entity_id: uuid(1) }), names)).toBe("Mei Ong");
    expect(subjectName(entry({ entity_type: "ParentTenant", entity_id: uuid(2) }), names)).toBeUndefined();
    expect(subjectName(entry({ entity_type: "Student", entity_id: uuid(1) }), names)).toBeUndefined();
    expect(subjectName(entry({ entity_type: "constructor", entity_id: uuid(1) }), names)).toBeUndefined();
  });
});

it("keeps the id beside a name another row shares, spacing aside, in the same table only", () => {
  const names = {
    students: new Map([[uuid(1), "Emma Ong"], [uuid(2), "Emma  Ong"], [uuid(3), "Ava"]]),
    classes: new Map([[uuid(4), "Ava"]]),
  };
  expect(distinctNames(names)).toEqual({
    students: new Map([[uuid(1), `Emma Ong (${uuid(1)})`], [uuid(2), `Emma  Ong (${uuid(2)})`], [uuid(3), "Ava"]]),
    classes: new Map([[uuid(4), "Ava"]]),
  });
});

it.each(["holiday_voided", "holiday_restored"])("names selected classes for %s", action => {
  const classes = [uuid(1), uuid(2)];
  expect(nameIds([entry({ action, new_value: { classes } })])).toEqual({ classes });
  expect(withNames("classes", classes, { classes: new Map([[uuid(1), "Morning"], [uuid(2), "Evening"]]) }))
    .toEqual(["Morning", "Evening"]);
});
