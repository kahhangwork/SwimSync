import { permissionsFromRows } from "./permissions";
import { describe, it, expect } from "vitest";
import {
  NAV,
  navFor,
  hasTenant,
  landingRoute,
  scopeForPath,
  groupedNavFor,
  groupIdForPath,
  NAV_GROUPS,
  TOP_LEVEL_HREFS,
  areaForPath,
} from "./adminNav";

const A_TENANT = "11111111-1111-1111-1111-111111111111";

describe("hasTenant", () => {
  it("is true only for a real id", () => {
    expect(hasTenant(A_TENANT)).toBe(true);
    expect(hasTenant(null)).toBe(false);
    expect(hasTenant(undefined)).toBe(false);
  });

  it("treats an empty string as no business", () => {
    expect(hasTenant("")).toBe(false);
  });
});

describe("areaForPath", () => {
  it("maps a page and its detail routes to the page's area", () => {
    expect(areaForPath("/invoices")).toBe("billing");
    expect(areaForPath("/invoices/abc")).toBe("billing");
    expect(areaForPath("/roles")).toBe("admins");
  });
  it("needs no area for the dashboard", () => expect(areaForPath("/dashboard")).toBeNull());
  it("fails CLOSED onto an area for an unknown path", () => {
    expect(areaForPath("/something-new")).toBe("operations");
  });
});

describe("navFor", () => {
  it("gives a business admin the seventeen business pages and NOT Platform", () => {
    const hrefs = navFor(A_TENANT).map((n) => n.href);
    expect(hrefs).toHaveLength(27);
    expect(hrefs).toContain("/roles");
    expect(hrefs).toContain("/business");
    expect(hrefs).toContain("/assessment");
    expect(hrefs).toContain("/accounting");
    expect(hrefs).toContain("/locations");
    expect(hrefs).toContain("/calendar");
    expect(hrefs).toContain("/lessons");
    expect(hrefs).toContain("/history");
    expect(hrefs).toContain("/dashboard");
    expect(hrefs).toContain("/wages");
    expect(hrefs).toContain("/packages");
    expect(hrefs).toContain("/holidays");
    expect(hrefs).toContain("/claims");
    expect(hrefs).toContain("/admins");
    expect(hrefs).toContain("/substitutes");
    expect(hrefs).not.toContain("/platform");
  });

  it("filters by the admin's ROLE when given one — view is enough, none hides", () => {
    const front = permissionsFromRows([{ area: "operations", level: "edit" }]);
    const hrefs = navFor(A_TENANT, front).map((n) => n.href);
    expect(hrefs).toContain("/dashboard");
    expect(hrefs).toContain("/lessons");
    expect(hrefs).not.toContain("/invoices");
    expect(hrefs).not.toContain("/admins");
    expect(hrefs).not.toContain("/roles");
    expect(hrefs).not.toContain("/accounting");
    expect(hrefs).not.toContain("/business");
    const billingView = permissionsFromRows([
      { area: "operations", level: "view" },
      { area: "billing", level: "view" },
    ]);
    expect(navFor(A_TENANT, billingView).map((n) => n.href)).toContain("/invoices");
  });

  it("the owner's grid (all edit) shows every business page", () => {
    const all = permissionsFromRows(
      ["operations", "profile", "admins", "pricing", "billing", "packages", "wages", "accounting"]
        .map((area) => ({ area, level: "edit" }))
    );
    expect(navFor(A_TENANT, all)).toHaveLength(27);
  });

  it("gives a platform admin ONLY Platform", () => {
    const hrefs = navFor(null).map((n) => n.href);
    expect(hrefs).toEqual(["/platform"]);
  });

  it("never returns both scopes at once", () => {
    for (const tenantId of [A_TENANT, null]) {
      const scopes = new Set(navFor(tenantId).map((n) => n.scope));
      expect(scopes.size).toBe(1);
    }
  });

  it("covers every NAV entry between the two audiences, so none is orphaned", () => {
    const total = navFor(A_TENANT).length + navFor(null).length;
    expect(total).toBe(NAV.length);
  });
});

describe("landingRoute", () => {
  it("sends a business admin to their dashboard", () => {
    expect(landingRoute(A_TENANT)).toBe("/dashboard");
  });

  it("sends a platform admin straight to Platform", () => {
    expect(landingRoute(null)).toBe("/platform");
  });

  it("never lands anyone on a page their nav does not contain", () => {
    for (const tenantId of [A_TENANT, null, "", undefined]) {
      const hrefs = navFor(tenantId).map((n) => n.href);
      expect(hrefs).toContain(landingRoute(tenantId));
    }
  });
});

describe("scopeForPath", () => {
  it("classifies the business pages as tenant-scoped", () => {
    expect(scopeForPath("/dashboard")).toBe("tenant");
    expect(scopeForPath("/students")).toBe("tenant");
    expect(scopeForPath("/wages")).toBe("tenant");
  });

  it("classifies /platform as platform-scoped", () => {
    expect(scopeForPath("/platform")).toBe("platform");
  });

  it("gives a detail route its section's scope", () => {
    expect(scopeForPath("/classes/abc-123")).toBe("tenant");
    expect(scopeForPath("/students/abc-123/edit")).toBe("tenant");
    expect(scopeForPath("/assessment/abc-123")).toBe("tenant");
  });

  it("FAILS CLOSED on an unknown path", () => {
    expect(scopeForPath("/some-new-page")).toBe("tenant");
    expect(scopeForPath("/")).toBe("tenant");
  });

  it("does not let a prefix collision steal another route", () => {
    expect(scopeForPath("/platformish")).toBe("tenant");
  });
});

describe("Trials", () => {
  it("is offered to a business admin", () => {
    expect(navFor(A_TENANT).map((i) => i.href)).toContain("/trials");
  });

  it("is NOT offered to the platform admin", () => {
    expect(navFor(null).map((i) => i.href)).not.toContain("/trials");
  });
});

describe("Make-ups", () => {
  it("is offered to a business admin", () => {
    expect(navFor(A_TENANT).map((i) => i.href)).toContain("/makeups");
  });

  it("is NOT offered to the platform admin", () => {
    expect(navFor(null).map((i) => i.href)).not.toContain("/makeups");
  });
});

describe("sidebar grouping (presentation layer over NAV)", () => {
  const groupHrefs = NAV_GROUPS.flatMap((g) => g.hrefs);
  const navHrefs = new Set(NAV.map((n) => n.href));

  it("every group href is a real NAV entry (no dangling href drops a page)", () => {
    for (const href of groupHrefs) expect(navHrefs.has(href)).toBe(true);
  });

  it("no href is claimed by two groups, or by a group AND the top level", () => {
    const all = [...groupHrefs, ...TOP_LEVEL_HREFS];
    expect(new Set(all).size).toBe(all.length);
  });

  it("partitions the tenant nav with nothing lost or duplicated", () => {
    const g = groupedNavFor(A_TENANT);
    const seen = [
      ...g.topLevel.map((n) => n.href),
      ...g.groups.flatMap((x) => x.items.map((n) => n.href)),
    ];
    expect(seen.length).toBe(navFor(A_TENANT).length);
    expect(new Set(seen)).toEqual(new Set(navFor(A_TENANT).map((n) => n.href)));
  });

  it("EVERY tenant page has a deliberate home — top-level or a group", () => {
    const homed = new Set([...groupHrefs, ...TOP_LEVEL_HREFS]);
    const orphans = navFor(A_TENANT)
      .map((n) => n.href)
      .filter((href) => !homed.has(href));
    expect(orphans).toEqual([]);
  });

  it("leads the top level with the five daily pages, in order", () => {
    const g = groupedNavFor(A_TENANT);
    expect(g.topLevel.slice(0, 5).map((n) => n.href)).toEqual([
      "/dashboard",
      "/students",
      "/classes",
      "/calendar",
      "/lessons",
    ]);
  });

  it("gives a platform admin one top-level Platform link and no groups", () => {
    const g = groupedNavFor(null);
    expect(g.topLevel.map((n) => n.href)).toEqual(["/platform"]);
    expect(g.groups).toEqual([]);
  });

  it("renders nothing while the tenant is still unresolved", () => {
    const g = groupedNavFor(undefined);
    expect(g.groups).toEqual([]);
  });
});

describe("groupIdForPath (auto-expand the active group)", () => {
  it("maps a page to its group", () => {
    expect(groupIdForPath("/invoices")).toBe("billing");
    expect(groupIdForPath("/claims")).toBe("families");
    expect(groupIdForPath("/holidays")).toBe("scheduling");
    expect(groupIdForPath("/history")).toBe("log");
    expect(groupIdForPath("/attendance")).toBe("log");
    expect(groupIdForPath("/lessons")).toBeNull();
  });

  it("opens the group for a detail route", () => {
    expect(groupIdForPath("/invoices/abc-123")).toBe("billing");
  });

  it("returns null for a top-level page or the platform link", () => {
    expect(groupIdForPath("/dashboard")).toBeNull();
    expect(groupIdForPath("/students")).toBeNull();
    expect(groupIdForPath("/platform")).toBeNull();
  });

  it("does not let a prefix collision open the wrong group", () => {
    expect(groupIdForPath("/invoicesish")).toBeNull();
  });
});
