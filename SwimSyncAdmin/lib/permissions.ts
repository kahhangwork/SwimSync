
export const ADMIN_AREAS = [
  "operations",
  "profile",
  "admins",
  "pricing",
  "billing",
  "packages",
  "wages",
  "accounting",
] as const;
export type AdminArea = (typeof ADMIN_AREAS)[number];

export const ADMIN_LEVELS = ["none", "view", "edit"] as const;
export type AdminLevel = (typeof ADMIN_LEVELS)[number];

export const AREA_LABELS: Record<AdminArea, string> = {
  operations: "Operations",
  profile: "Business profile",
  admins: "Admins & roles",
  pricing: "Pricing",
  billing: "Billing & payments",
  packages: "Packages & referrals",
  wages: "Wages",
  accounting: "Accounting",
};

export const AREA_HINTS: Record<AdminArea, string> = {
  operations: "Students, classes, lessons, attendance, coaches, trials, make-ups, holidays",
  profile: "Business name, contact number, logo, join code",
  admins: "Invite, deactivate and change the role of co-admins",
  pricing: "Class prices and trial prices",
  billing: "Invoices, credit notes, payments, PayNow",
  packages: "Packages, package settings, referrals",
  wages: "Coach rates and payouts",
  accounting: "Monthly revenue and cost figures",
};

export type Grid = Record<AdminArea, AdminLevel>;

export type Permissions = {
  levels: Grid;
};

const RANK: Record<AdminLevel, number> = { none: 0, view: 1, edit: 2 };

export const NO_ACCESS: Grid = Object.fromEntries(
  ADMIN_AREAS.map((a) => [a, "none"])
) as Grid;

export function permissionsFromRows(
  rows: readonly { area: string; level: string }[] | null | undefined
): Permissions {
  const levels: Grid = { ...NO_ACCESS };
  for (const r of rows ?? []) {
    if ((ADMIN_AREAS as readonly string[]).includes(r.area) &&
        (ADMIN_LEVELS as readonly string[]).includes(r.level)) {
      levels[r.area as AdminArea] = r.level as AdminLevel;
    }
  }
  return { levels };
}

export function can(perms: Permissions, area: AdminArea, level: AdminLevel): boolean {
  return RANK[perms.levels[area]] >= RANK[level];
}

export function gridProblem(grid: Grid): string | null {
  const anyAccess = ADMIN_AREAS.some((a) => a !== "operations" && grid[a] !== "none");
  if (anyAccess && grid.operations === "none") {
    return "A role with any access needs Operations at least View — every page shows student and class names.";
  }
  return null;
}

export function isWithin(role: Grid, ref: Grid): boolean {
  return ADMIN_AREAS.every((a) => RANK[role[a]] <= RANK[ref[a]]);
}
