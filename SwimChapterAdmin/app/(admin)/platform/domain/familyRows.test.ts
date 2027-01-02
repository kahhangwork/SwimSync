
import { describe, expect, it } from "vitest";
import { buildFamilyRows, familyMessage } from "./familyRows";

const membership = (over: Record<string, unknown> = {}) => ({
  parent_id: "p1",
  tenant_id: "t1",
  is_active: true,
  tenants: { display_name: "Alpha Swim" },
  parents: { profile_id: "u1", profiles: { full_name: "Ada Parent", email: "ada@example.com" } },
  ...over,
});

const kid = (over: Record<string, unknown> = {}) => ({
  parent_id: "p1",
  students: { full_name: "Kid One", is_active: true, tenant_id: "t1" },
  ...over,
});

describe("buildFamilyRows", () => {
  it("renders a membership with no matching children as an empty list", () => {
    const rows = buildFamilyRows([membership()], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].children).toEqual([]);
    expect(rows[0].parent_name).toBe("Ada Parent");
    expect(rows[0].tenant_name).toBe("Alpha Swim");
  });

  it("attributes a child only when BOTH parent_id and tenant_id match", () => {
    const rows = buildFamilyRows(
      [membership()],
      [
        kid(),
        kid({ parent_id: "p2" }),
        kid({ students: { full_name: "Other Tenant Kid", is_active: true, tenant_id: "t2" } }),
      ]
    );
    expect(rows[0].children).toEqual([{ full_name: "Kid One", is_active: true }]);
  });

  it("degrades a missing embed to an em dash instead of throwing", () => {
    const rows = buildFamilyRows(
      [membership({ tenants: null, parents: null })],
      []
    );
    expect(rows[0].parent_name).toBe("—");
    expect(rows[0].email).toBe("—");
    expect(rows[0].tenant_name).toBe("—");
  });

  it("passes family_active through unchanged", () => {
    expect(buildFamilyRows([membership({ is_active: false })], [])[0].family_active).toBe(false);
    expect(buildFamilyRows([membership({ is_active: true })], [])[0].family_active).toBe(true);
  });

  it("gives a two-business parent two rows, each holding only that business's children", () => {
    const rows = buildFamilyRows(
      [
        membership(),
        membership({ tenant_id: "t2", tenants: { display_name: "Beta Swim" } }),
      ],
      [
        kid(),
        kid({ students: { full_name: "Kid Two", is_active: false, tenant_id: "t2" } }),
      ]
    );
    expect(rows).toHaveLength(2);
    expect(rows.map(r => [r.parent_id, r.tenant_id])).toEqual([["p1", "t1"], ["p1", "t2"]]);
    expect(rows[0].tenant_name).toBe("Alpha Swim");
    expect(rows[0].children).toEqual([{ full_name: "Kid One", is_active: true }]);
    expect(rows[1].tenant_name).toBe("Beta Swim");
    expect(rows[1].children).toEqual([{ full_name: "Kid Two", is_active: false }]);
  });

  it("treats a null children result as no children, not as a crash", () => {
    expect(buildFamilyRows([membership()], null)[0].children).toEqual([]);
  });
});

describe("familyMessage", () => {
  it("says nothing for an ordinary non-empty result", () => {
    expect(familyMessage(3, false)).toBeNull();
  });

  it("reports an empty result", () => {
    expect(familyMessage(0, false)).toBe("No families matched.");
  });

  it("accepts a complete list at and beyond 1000", () => {
    expect(familyMessage(1000, false)).toBeNull();
    expect(familyMessage(1001, false)).toBeNull();
  });

  it("uses the singular when one family's children failed to load", () => {
    expect(familyMessage(1, true)).toBe(
      "Found 1 family, but their children could not be loaded — try again."
    );
  });

  it("uses the plural for more than one", () => {
    expect(familyMessage(2, true)).toBe(
      "Found 2 families, but their children could not be loaded — try again."
    );
  });

  it("lets the EMPTY-result message win over the failure message", () => {
    expect(familyMessage(0, true)).toBe("No families matched.");
  });

  it("reports failed children at any size", () => {
    expect(familyMessage(1000, true)).toContain("children could not be loaded");
  });
});
