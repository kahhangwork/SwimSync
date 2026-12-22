
export type CoverageVerdict = "package" | "mixed" | "ad_hoc";

export const NO_END_DATE = "No end date";

export type StudentCoverage = {
  parentId: string;
  tenantId: string;
  coverage: CoverageVerdict;
  lessonsRemaining: number | null;
  low: boolean;
  packageId: string | null;
  packageName: string | null;
  expiresOn: string | null;
};

export const hasNoEndDate = (c: Pick<StudentCoverage, "packageId" | "expiresOn">): boolean =>
  c.packageId !== null && c.expiresOn === null;

export type CoverageLabel = Pick<
  StudentCoverage,
  "coverage" | "lessonsRemaining"
>;

const VERDICTS: ReadonlySet<string> = new Set(["package", "mixed", "ad_hoc"]);

export function coverageByStudent(
  rows: unknown
): Map<string, StudentCoverage> {
  const map = new Map<string, StudentCoverage>();
  if (!Array.isArray(rows)) return map;
  for (const raw of rows) {
    const r = raw as {
      student_id?: unknown;
      parent_id?: unknown;
      tenant_id?: unknown;
      coverage?: unknown;
      lessons_remaining?: unknown;
      low?: unknown;
      package_id?: unknown;
      package_name?: unknown;
      expires_on?: unknown;
    } | null;
    if (
      !r ||
      typeof r.student_id !== "string" ||
      typeof r.parent_id !== "string" ||
      typeof r.tenant_id !== "string" ||
      typeof r.coverage !== "string" ||
      !VERDICTS.has(r.coverage) ||
      (typeof r.package_id === "string" && r.expires_on !== null && typeof r.expires_on !== "string")
    )
      continue;
    map.set(r.student_id, {
      parentId: r.parent_id,
      tenantId: r.tenant_id,
      coverage: r.coverage as CoverageVerdict,
      lessonsRemaining:
        typeof r.lessons_remaining === "number" ? r.lessons_remaining : null,
      low: r.low === true,
      packageId: typeof r.package_id === "string" ? r.package_id : null,
      packageName: typeof r.package_name === "string" ? r.package_name : null,
      expiresOn: typeof r.expires_on === "string" ? r.expires_on : null,
    });
  }
  return map;
}

export function familyLessonsByParent(
  rows: unknown,
  todaySg: string
): Map<string, number> {
  const map = new Map<string, number>();
  if (!Array.isArray(rows)) return map;
  for (const raw of rows) {
    const r = raw as {
      parent_id?: unknown;
      expires_on?: unknown;
      live_lessons_remaining?: unknown;
    } | null;
    if (
      !r ||
      typeof r.parent_id !== "string" ||
      (r.expires_on !== null && (typeof r.expires_on !== "string" || r.expires_on < todaySg))
    )
      continue;
    const n =
      typeof r.live_lessons_remaining === "number"
        ? r.live_lessons_remaining
        : Number(r.live_lessons_remaining ?? 0);
    if (!Number.isFinite(n)) continue;
    map.set(r.parent_id, (map.get(r.parent_id) ?? 0) + n);
  }
  return map;
}


export function familyLabel(
  byParent: Map<string, number>,
  parentId: string | null | undefined
): CoverageLabel {
  if (parentId && byParent.has(parentId)) {
    return {
      coverage: "package",
      lessonsRemaining: byParent.get(parentId) ?? 0,
    };
  }
  return { coverage: "ad_hoc", lessonsRemaining: null };
}
