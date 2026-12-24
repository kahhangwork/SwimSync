import type { LucideIcon } from "lucide-react";
import { can, type AdminArea, type Permissions } from "@/lib/permissions";
import {
  BarChart3,
  CalendarDays,
  Globe,
  Home,
  Layers,
  Receipt,
  Settings,
  UserCog,
  Users,
} from "lucide-react";

export type NavScope = "tenant" | "platform";

export type NavItem = {
  href: string;
  label: string;
  scope: NavScope;
  area: AdminArea | null;
  sharedWith?: AdminArea;
};

export const NAV: readonly NavItem[] = [
  { href: "/dashboard",    label: "Home",              scope: "tenant",   area: null },
  { href: "/calendar",     label: "Calendar",          scope: "tenant",   area: "operations" },
  { href: "/lessons",      label: "Lessons to mark",   scope: "tenant",   area: "operations" },
  { href: "/makeups",      label: "Make-ups",          scope: "tenant",   area: "operations" },
  { href: "/substitutes",  label: "Substitutes",       scope: "tenant",   area: "operations" },
  { href: "/holidays",     label: "Holidays",          scope: "tenant",   area: "operations" },
  { href: "/students",     label: "Students",          scope: "tenant",   area: "operations" },
  { href: "/parents",      label: "Families",          scope: "tenant",   area: "operations" },
  { href: "/trials",       label: "Trials",            scope: "tenant",   area: "operations" },
  { href: "/unassigned",   label: "No class yet",      scope: "tenant",   area: "operations" },
  { href: "/claims",       label: "Parent requests",   scope: "tenant",   area: "operations" },
  { href: "/progress",     label: "Progress updates",  scope: "tenant",   area: "operations" },
  { href: "/classes",      label: "Classes",           scope: "tenant",   area: "operations" },
  { href: "/assessment",   label: "Assessment",        scope: "tenant",   area: "operations" },
  { href: "/overview",     label: "Overview",          scope: "tenant",   area: "billing" },
  { href: "/invoices",     label: "Monthly invoices",  scope: "tenant",   area: "billing" },
  { href: "/packages",     label: "Packages",          scope: "tenant",   area: "packages" },
  { href: "/credit-notes", label: "Credit notes",      scope: "tenant",   area: "billing" },
  { href: "/referrals",    label: "Referrals",         scope: "tenant",   area: "packages" },
  { href: "/coaches",      label: "Coaches",           scope: "tenant",   area: "operations" },
  { href: "/wages",        label: "Monthly pay",       scope: "tenant",   area: "wages" },
  { href: "/accounting",   label: "Accounting",        scope: "tenant",   area: "accounting" },
  { href: "/attendance",   label: "Attendance",        scope: "tenant",   area: "operations" },
  { href: "/history",      label: "Change history",    scope: "tenant",   area: "operations" },
  { href: "/business",     label: "Business profile",  scope: "tenant",   area: "profile" },
  { href: "/admins",       label: "Admins and roles",  scope: "tenant",   area: "admins" },
  { href: "/roles",        label: "Admins and roles",  scope: "tenant",   area: "admins" },
  { href: "/locations",    label: "Locations",         scope: "tenant",   area: "operations" },
  { href: "/levels",       label: "Levels and grades", scope: "tenant",   area: "operations" },
  { href: "/settings/setup", label: "Setup checklist",        scope: "tenant", area: null },
  { href: "/settings/class-types", label: "Class types",      scope: "tenant", area: "operations" },
  { href: "/settings/progress", label: "Update schedule",     scope: "tenant", area: "operations" },
  { href: "/settings/packages", label: "Packages for sale",   scope: "tenant", area: "packages" },
  { href: "/settings/invoices", label: "Invoices and PayNow", scope: "tenant", area: "billing" },
  { href: "/settings/missed-lessons", label: "Missed lessons", scope: "tenant", area: "billing", sharedWith: "packages" },
  { href: "/settings/coach-pay", label: "Coach pay rules",    scope: "tenant", area: "wages" },
  { href: "/settings/referrals", label: "Referral programme", scope: "tenant", area: "packages" },
  { href: "/platform",     label: "Platform",          scope: "platform", area: null },
];

export function isUnder(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

export function hasTenant(tenantId: string | null | undefined): boolean {
  return typeof tenantId === "string" && tenantId.length > 0;
}

export function seesPage(perms: Permissions, page: Pick<NavItem, "area" | "sharedWith">): boolean {
  return page.area === null || can(perms, page.area, "view") || (page.sharedWith !== undefined && can(perms, page.sharedWith, "view"));
}

export function navFor(
  tenantId: string | null | undefined,
  perms?: Permissions
): NavItem[] {
  const scope: NavScope = hasTenant(tenantId) ? "tenant" : "platform";
  return NAV.filter(
    (n) => n.scope === scope && (!perms || seesPage(perms, n))
  );
}

export function areaForPath(pathname: string): AdminArea | null {
  const match = NAV.find((n) => isUnder(pathname, n.href));
  return match ? match.area : "operations";
}

export function accessForPath(pathname: string): Pick<NavItem, "area" | "sharedWith"> {
  return NAV.find((n) => isUnder(pathname, n.href)) ?? { area: "operations" };
}

export function scopeForPath(pathname: string): NavScope {
  const match = NAV.find((n) => isUnder(pathname, n.href));
  return match?.scope ?? "tenant";
}

export function landingRoute(tenantId: string | null | undefined): string {
  return hasTenant(tenantId) ? "/dashboard" : "/platform";
}

export type NavSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  hrefs: readonly string[];
};

export const NAV_SECTIONS: readonly NavSection[] = [
  { id: "home",     label: "Home",     icon: Home,         hrefs: ["/dashboard"] },
  { id: "schedule", label: "Schedule", icon: CalendarDays, hrefs: ["/calendar", "/lessons", "/makeups", "/substitutes", "/holidays"] },
  { id: "students", label: "Students", icon: Users,        hrefs: ["/students", "/parents", "/trials", "/unassigned", "/claims", "/progress", "/referrals"] },
  { id: "classes",  label: "Classes",  icon: Layers,       hrefs: ["/classes", "/assessment"] },
  { id: "billing",  label: "Billing",  icon: Receipt,      hrefs: ["/overview", "/invoices", "/packages"] },
  { id: "team",     label: "Team",     icon: UserCog,      hrefs: ["/coaches", "/wages"] },
  { id: "reports",  label: "Reports",  icon: BarChart3,    hrefs: ["/accounting", "/attendance", "/history"] },
  { id: "settings", label: "Settings", icon: Settings,     hrefs: ["/settings/setup", "/business", "/admins", "/roles", "/settings/class-types", "/locations", "/levels", "/settings/progress", "/settings/invoices", "/settings/packages", "/settings/missed-lessons", "/settings/coach-pay", "/settings/referrals"] },
  { id: "platform", label: "Platform", icon: Globe,        hrefs: ["/platform"] },
];

export const SETTINGS_FOR: Readonly<Record<string, string>> = {
  "/trials": "/settings/class-types",
  "/classes": "/settings/class-types",
  "/assessment": "/levels",
  "/progress": "/settings/progress",
  "/holidays": "/settings/packages",
  "/packages": "/settings/packages",
  "/overview": "/settings/invoices",
  "/invoices": "/settings/invoices",
  "/wages": "/settings/coach-pay",
  "/referrals": "/settings/referrals",
};

export const OPENS_FROM: Readonly<Record<string, string>> = { "/credit-notes": "/invoices" };

export const tabFor = (pathname: string): string => OPENS_FROM[pathname] ?? pathname;

export type VisibleSection = { section: NavSection; tabs: NavItem[] };

export function sectionsFor(
  tenantId: string | null | undefined,
  perms?: Permissions
): VisibleSection[] {
  const byHref = new Map(navFor(tenantId, perms).map((n) => [n.href, n]));
  return NAV_SECTIONS.map((section) => ({
    section,
    tabs: section.hrefs.flatMap((href) => byHref.get(href) ?? []),
  })).filter(({ tabs }) => tabs.length > 0);
}

export function sectionForPath(pathname: string): NavSection | null {
  return NAV_SECTIONS.find((s) => s.hrefs.some((href) => isUnder(tabFor(pathname), href))) ?? null;
}
