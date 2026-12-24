import { ADMIN_AREAS, permissionsFromRows } from "./permissions";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  NAV,
  navFor,
  hasTenant,
  landingRoute,
  scopeForPath,
  sectionsFor,
  sectionForPath,
  NAV_SECTIONS,
  OPENS_FROM,
  SETTINGS_FOR,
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

describe("a page two areas share", () => {
  const see = (...areas: string[]) =>
    navFor(A_TENANT, permissionsFromRows(areas.map((area) => ({ area, level: "view" })))).some((n) => n.href === "/settings/missed-lessons");

  it("is seen by either area, and by nobody else", () => {
    expect([see("billing"), see("packages"), see("operations", "wages")]).toEqual([true, true, false]);
  });
});

describe("navFor", () => {
  it("gives a business admin every business page and NOT Platform", () => {
    const hrefs = navFor(A_TENANT).map((n) => n.href);
    expect(hrefs).toHaveLength(37);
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
    expect(navFor(A_TENANT, all)).toHaveLength(37);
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

describe("every page keeps its permission area", () => {
  it("pins each address to its area", () => {
    expect(Object.fromEntries(NAV.map((n) => [n.href, n.area]))).toEqual({
      "/dashboard": null,
      "/calendar": "operations",
      "/lessons": "operations",
      "/makeups": "operations",
      "/substitutes": "operations",
      "/holidays": "operations",
      "/students": "operations",
      "/parents": "operations",
      "/trials": "operations",
      "/unassigned": "operations",
      "/claims": "operations",
      "/progress": "operations",
      "/classes": "operations",
      "/assessment": "operations",
      "/overview": "billing",
      "/invoices": "billing",
      "/packages": "packages",
      "/credit-notes": "billing",
      "/referrals": "packages",
      "/coaches": "operations",
      "/wages": "wages",
      "/accounting": "accounting",
      "/attendance": "operations",
      "/history": "operations",
      "/business": "profile",
      "/admins": "admins",
      "/roles": "admins",
      "/locations": "operations",
      "/levels": "operations",
      "/settings/setup": null,
      "/settings/class-types": "operations",
      "/settings/progress": "operations",
      "/settings/packages": "packages",
      "/settings/invoices": "billing",
      "/settings/missed-lessons": "billing",
      "/settings/coach-pay": "wages",
      "/settings/referrals": "packages",
      "/platform": null,
    });
  });
});

describe("sections and tabs (presentation layer over NAV)", () => {
  const role = (...areas: string[]) => permissionsFromRows(areas.map((area) => ({ area, level: "view" })));

  it("puts every page in exactly one section", () => {
    const placed = NAV_SECTIONS.flatMap((s) => s.hrefs);
    expect([...placed, ...Object.keys(OPENS_FROM)].sort()).toEqual(NAV.map((n) => n.href).sort());
  });

  it("gives a business the eight sections, in order", () => {
    expect(sectionsFor(A_TENANT).map((s) => s.section.label)).toEqual(
      ["Home", "Schedule", "Students", "Classes", "Billing", "Team", "Reports", "Settings"]
    );
  });

  it.each([
    ["owner", A_TENANT, role(...ADMIN_AREAS), ["home", "schedule", "students", "classes", "billing", "team", "reports", "settings"]],
    ["front desk", A_TENANT, role("operations"), ["home", "schedule", "students", "classes", "team", "reports", "settings"]],
    ["billing view", A_TENANT, role("billing"), ["home", "billing", "settings"]],
    ["packages only", A_TENANT, role("packages"), ["home", "students", "billing", "settings"]],
    ["wages only", A_TENANT, role("wages"), ["home", "team", "settings"]],
    ["platform admin", null, role(), ["platform"]],
  ])("%s: every link is allowed, every section opens on a page they can see, none is lost", (_name, tenant, perms, ids) => {
    const allowed = navFor(tenant, perms).map((n) => n.href);
    const sections = sectionsFor(tenant, perms);
    expect(sections.map((s) => s.section.id)).toEqual(ids);
    const shown = sections.flatMap((s) => s.tabs.map((t) => t.href));
    const inside = Object.keys(OPENS_FROM).filter((href) => shown.includes(OPENS_FROM[href]));
    expect([...shown, ...inside].sort()).toEqual([...allowed].sort());
    for (const { tabs } of sections) expect(allowed).toContain(tabs[0].href);
  });

  it("opens Billing and Students on the first page the role can see", () => {
    const first = (area: string, id = "billing") => sectionsFor(A_TENANT, role(area)).find((s) => s.section.id === id)!.tabs[0].href;
    expect(first("billing")).toBe("/overview");
    expect(first("packages")).toBe("/packages");
    expect(first("packages", "students")).toBe("/referrals");
  });
});

describe("a page's link to its settings", () => {
  it("goes from a working page to a settings page", () => {
    for (const [from, to] of Object.entries(SETTINGS_FOR)) {
      expect([sectionForPath(from) !== null, sectionForPath(from)?.id === "settings", sectionForPath(to)?.id]).toEqual([true, false, "settings"]);
    }
  });
});

describe("sectionForPath", () => {
  it.each([
    ["/dashboard", "home"],
    ["/overview", "billing"],
    ["/invoices", "billing"],
    ["/credit-notes", "billing"],
    ["/lessons/abc/2026-12-22", "schedule"],
    ["/assessment/abc", "classes"],
    ["/levels", "settings"],
    ["/settings/coach-pay", "settings"],
    ["/settings/setup", "settings"],
    ["/platform", "platform"],
  ])("%s belongs to %s", (path, id) => expect(sectionForPath(path)?.id).toBe(id));

  it("does not let a prefix collision mark the wrong section", () => {
    expect(sectionForPath("/invoicesish")).toBeNull();
  });
});

describe("a page without a tab", () => {
  const page = (href: string) => readFileSync(join(__dirname, "..", "app", "(admin)", href, "page.tsx"), "utf8");
  const area = (href: string) => NAV.find((n) => n.href === href)!.area;

  it.each(Object.entries(OPENS_FROM))("%s is linked from %s, links back, and needs the same permission", (href, parent) => {
    const label = NAV.find((n) => n.href === parent)!.label;
    const folder = join(__dirname, "..", "app", "(admin)", parent, "ui");
    const shown = [page(parent), ...readdirSync(folder).filter((f) => /(?<!\.test)\.tsx$/.test(f)).map((f) => readFileSync(join(folder, f), "utf8"))];
    expect(shown.filter((src) => new RegExp(`(related=\\{\\{ href: |<Link href=)"${href}"`).test(src))).toHaveLength(1);
    expect(page(href)).toContain(`back={{ href: "${parent}", label: "${label}" }}`);
    expect(area(href)).toBe(area(parent));
  });
});

describe("a page's heading is its name in the menu", () => {
  const PAGES = join(__dirname, "..", "app", "(admin)");

  it.each(NAV.map((n) => [n.href, n.label]))("%s is headed %s", (href, label) => {
    const src = readFileSync(join(PAGES, href, "page.tsx"), "utf8");
    const titles = [...src.matchAll(/<PageHeader\s+title="([^"]*)"/g)].map((m) => m[1]);
    expect(titles.length).toBeGreaterThan(0);
    expect(new Set(titles)).toEqual(new Set([label]));
  });
});
