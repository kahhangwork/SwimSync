
export type LandingRole =
  | "parent"
  | "coach"
  | "tenant_admin"
  | "platform_admin"
  | string
  | null
  | undefined;

export type Landing =
  | { route: "/(parent)/home" }
  | { route: "/(coach)/schedule" }
  | { route: null; reason: string };

export function landingFor(
  role: LandingRole,
  isCoach: boolean,
  isParent: boolean = role === "parent"
): Landing {
  if (role === "parent" || isParent) return { route: "/(parent)/home" };

  if (isCoach) return { route: "/(coach)/schedule" };

  if (role === "tenant_admin" || role === "platform_admin") {
    return {
      route: null,
      reason:
        "Admin accounts use the web panel at admin.swimchapter.com — there's nothing to manage in the mobile app.",
    };
  }

  return {
    route: null,
    reason: "Unrecognised role. Please contact support.",
  };
}

export const LANDING_SEGMENTS: Record<NonNullable<Landing["route"]>, readonly string[]> = {
  "/(parent)/home": ["home", "attendance", "billing", "profile"],
  "/(coach)/schedule": ["schedule", "week", "students", "classes", "pay", "settings"],
};

export function isInsideLanding(
  pathname: string,
  route: NonNullable<Landing["route"]>
): boolean {
  const first = pathname.split("/").filter(Boolean)[0];
  return first !== undefined && LANDING_SEGMENTS[route].includes(first);
}
