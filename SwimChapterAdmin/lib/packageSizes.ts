import type { StudentCoverage } from "./packageCoverage";

export type PackageSize = {
  id: string;
  parentId: string;
  tenantId: string;
  studentId: string | null;
  categoryId: string | null;
  startsOn: string;
  expiresOn: string | null;
  bought: number;
  left: number;
};

const total = (sizes: PackageSize[], key: "bought" | "left") => sizes.reduce((sum, p) => sum + p[key], 0);

const heldBy = (sizes: PackageSize[], today: string, parentId: string, tenantId: string) =>
  sizes.filter((p) => p.parentId === parentId && p.tenantId === tenantId &&
    (p.expiresOn === null || p.expiresOn >= today));

const boughtWhenLeftIs = (shown: number | null, sizes: PackageSize[]) =>
  sizes.length > 0 && total(sizes, "left") === shown ? total(sizes, "bought") : null;

export function familyLessonsBought(
  sizes: PackageSize[], today: string, parentId: string, tenantId: string, shown: number | null,
): number | null {
  return boughtWhenLeftIs(shown, heldBy(sizes, today, parentId, tenantId));
}

export function childLessonsBought(
  sizes: PackageSize[],
  today: string,
  studentId: string,
  coverage: Pick<StudentCoverage, "parentId" | "tenantId" | "packageId" | "lessonsRemaining">,
): number | null {
  const open = heldBy(sizes, today, coverage.parentId, coverage.tenantId)
    .filter((p) => p.startsOn <= today && (p.studentId === null || p.studentId === studentId));
  const current = open.find((p) => p.id === coverage.packageId);
  const surelyUsable = open.filter((p) => p.categoryId === null || p.categoryId === current?.categoryId);
  if (open.some((p) => p.left === 0 && !surelyUsable.includes(p))) return null;
  return boughtWhenLeftIs(coverage.lessonsRemaining, open) ??
    boughtWhenLeftIs(coverage.lessonsRemaining, surelyUsable);
}
