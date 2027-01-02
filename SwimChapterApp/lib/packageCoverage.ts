
export type CoverageVerdict = "package" | "mixed" | "ad_hoc";

export type StudentCoverage = {
  parentId: string;
  tenantId: string;
  coverage: CoverageVerdict;
  lessonsRemaining: number | null;
  packageId: string | null;
  own?: boolean;
};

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
      package_id?: unknown;
    } | null;
    if (
      !r ||
      typeof r.student_id !== "string" ||
      typeof r.parent_id !== "string" ||
      typeof r.tenant_id !== "string" ||
      typeof r.coverage !== "string" ||
      !VERDICTS.has(r.coverage)
    )
      continue;
    map.set(r.student_id, {
      parentId: r.parent_id,
      tenantId: r.tenant_id,
      coverage: r.coverage as CoverageVerdict,
      lessonsRemaining:
        typeof r.lessons_remaining === "number" ? r.lessons_remaining : null,
      packageId: typeof r.package_id === "string" ? r.package_id : null,
    });
  }
  return map;
}

export function describeCoverage(
  c: StudentCoverage | undefined,
  childName?: string | null
): string | null {
  if (!c) return null;
  if (c.coverage === "ad_hoc") return "Ad-hoc — billed per lesson";
  const n = c.lessonsRemaining ?? 0;
  const lessons = `${n} lesson${n === 1 ? "" : "s"} left`;
  return c.coverage === "mixed"
    ? `Mixed — ${lessons} · some classes bill per lesson`
    : c.own
      ? `Package — ${lessons} · ${childName ? `${childName}'s` : "this child's"} own`
      : `Package — ${lessons} · shared across the family`;
}
