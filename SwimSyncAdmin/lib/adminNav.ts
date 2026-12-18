
import type { LucideIcon } from "lucide-react";
import { can, type AdminArea, type Permissions } from "@/lib/permissions";
import {
  LayoutDashboard,
  UserX,
  Layers,
  Users,
  CalendarCheck,
  Sparkles,
  Receipt,
  FileText,
  UserCog,
  Wallet,
  Globe,
  UsersRound,
  Waves,
  Package,
  UserCheck,
  RefreshCcw,
  ShieldCheck,
  ArrowLeftRight,
  CalendarX,
  Gift,
  History,
  CalendarDays,
  ListChecks,
  Calculator,
  MapPin,
  ClipboardCheck,
  KeyRound,
  Building2,
} from "lucide-react";

export type NavScope = "tenant" | "platform";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  scope: NavScope;
  area: AdminArea | null;
};

export const NAV: readonly NavItem[] = [
  { href: "/dashboard",    label: "Dashboard",            icon: LayoutDashboard, scope: "tenant", area: null },
  { href: "/unassigned",   label: "Unassigned",           icon: UserX,           scope: "tenant", area: "operations" },
  { href: "/classes",      label: "Classes",              icon: Layers,          scope: "tenant", area: "operations" },
  { href: "/students",     label: "Students",             icon: Users,           scope: "tenant", area: "operations" },
  { href: "/claims",       label: "Parent Requests",      icon: UserCheck,       scope: "tenant", area: "operations" },
  { href: "/assessment",   label: "Assessment",           icon: ClipboardCheck,  scope: "tenant", area: "operations" },
  { href: "/levels",       label: "Levels",               icon: Waves,           scope: "tenant", area: "operations" },
  { href: "/locations",    label: "Locations",            icon: MapPin,          scope: "tenant", area: "operations" },
  { href: "/parents",      label: "Parents",              icon: UsersRound,      scope: "tenant", area: "operations" },
  { href: "/attendance",   label: "Attendance Log",       icon: CalendarCheck,   scope: "tenant", area: "operations" },
  { href: "/calendar",     label: "Calendar",             icon: CalendarDays,    scope: "tenant", area: "operations" },
  { href: "/lessons",      label: "Lessons",              icon: ListChecks,      scope: "tenant", area: "operations" },
  { href: "/substitutes",  label: "Substitutes",          icon: ArrowLeftRight,  scope: "tenant", area: "operations" },
  { href: "/trials",       label: "Trials",               icon: Sparkles,        scope: "tenant", area: "operations" },
  { href: "/makeups",      label: "Make-ups",             icon: RefreshCcw,      scope: "tenant", area: "operations" },
  { href: "/invoices",     label: "Invoices",             icon: Receipt,         scope: "tenant", area: "billing" },
  { href: "/packages",     label: "Packages",             icon: Package,         scope: "tenant", area: "packages" },
  { href: "/referrals",    label: "Referrals",            icon: Gift,            scope: "tenant", area: "packages" },
  { href: "/holidays",     label: "Holidays",             icon: CalendarX,       scope: "tenant", area: "operations" },
  { href: "/credit-notes", label: "Credit Notes",         icon: FileText,        scope: "tenant", area: "billing" },
  { href: "/coaches",      label: "Coaches",              icon: UserCog,         scope: "tenant", area: "operations" },
  { href: "/business",     label: "Business",             icon: Building2,       scope: "tenant", area: "profile" },
  { href: "/admins",       label: "Admins",               icon: ShieldCheck,     scope: "tenant", area: "admins" },
  { href: "/roles",        label: "Roles",                icon: KeyRound,        scope: "tenant", area: "admins" },
  { href: "/wages",        label: "Wages",                icon: Wallet,          scope: "tenant", area: "wages" },
  { href: "/accounting",   label: "Accounting",           icon: Calculator,      scope: "tenant", area: "accounting" },
  { href: "/history",      label: "Change History",       icon: History,         scope: "tenant", area: "operations" },
  { href: "/platform",     label: "Platform",             icon: Globe,           scope: "platform", area: null },
];

export function hasTenant(tenantId: string | null | undefined): boolean {
  return typeof tenantId === "string" && tenantId.length > 0;
}

export function navFor(
  tenantId: string | null | undefined,
  perms?: Permissions
): NavItem[] {
  const scope: NavScope = hasTenant(tenantId) ? "tenant" : "platform";
  return NAV.filter(
    (n) => n.scope === scope && (!perms || n.area === null || can(perms, n.area, "view"))
  );
}

export function areaForPath(pathname: string): AdminArea | null {
  const match = NAV.find(
    (n) => pathname === n.href || pathname.startsWith(n.href + "/")
  );
  return match ? match.area : "operations";
}

export function scopeForPath(pathname: string): NavScope {
  const match = NAV.find(
    (n) => pathname === n.href || pathname.startsWith(n.href + "/")
  );
  return match?.scope ?? "tenant";
}

export function landingRoute(tenantId: string | null | undefined): string {
  return hasTenant(tenantId) ? "/dashboard" : "/platform";
}


export type NavGroup = {
  id: string;
  label: string;
  hrefs: readonly string[];
};

export const TOP_LEVEL_HREFS: readonly string[] = [
  "/dashboard",
  "/students",
  "/classes",
  "/calendar",
  "/lessons",
  "/assessment",
];

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "families",   label: "Families",   hrefs: ["/trials", "/unassigned", "/claims", "/parents"] },
  { id: "billing",    label: "Billing",    hrefs: ["/invoices", "/credit-notes", "/packages", "/referrals", "/wages", "/accounting"] },
  { id: "scheduling", label: "Scheduling", hrefs: ["/makeups", "/substitutes", "/holidays"] },
  { id: "log",        label: "Log",        hrefs: ["/attendance", "/history"] },
  { id: "settings",   label: "Settings",   hrefs: ["/levels", "/locations", "/coaches", "/business", "/admins", "/roles"] },
];

export type GroupedNav = {
  topLevel: NavItem[];
  groups: { group: NavGroup; items: NavItem[] }[];
};

export function groupedNavFor(
  tenantId: string | null | undefined,
  perms?: Permissions
): GroupedNav {
  const items = navFor(tenantId, perms);
  const byHref = new Map(items.map((n) => [n.href, n]));
  const claimed = new Set<string>();

  const groups = NAV_GROUPS.map((group) => {
    const groupItems = group.hrefs
      .map((href) => byHref.get(href))
      .filter((n): n is NavItem => n !== undefined);
    groupItems.forEach((n) => claimed.add(n.href));
    return { group, items: groupItems };
  }).filter((g) => g.items.length > 0);

  const preferred = TOP_LEVEL_HREFS
    .map((href) => byHref.get(href))
    .filter((n): n is NavItem => n !== undefined);
  preferred.forEach((n) => claimed.add(n.href));

  const rest = items.filter((n) => !claimed.has(n.href));
  return { topLevel: [...preferred, ...rest], groups };
}

export function groupIdForPath(pathname: string): string | null {
  for (const group of NAV_GROUPS) {
    if (group.hrefs.some((h) => pathname === h || pathname.startsWith(h + "/"))) {
      return group.id;
    }
  }
  return null;
}
