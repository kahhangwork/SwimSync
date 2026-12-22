import { useMemo } from "react";
import { todayInSg } from "@/lib/lessonDates";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { childLessonsBought } from "@/lib/packageSizes";
import { usePackageSizes } from "@/lib/packageSizes.hook";

export function useLessonsBought(money: boolean, covMap: Map<string, StudentCoverage>) {
  const holders = money ? [...covMap.values()].filter((c) => c.lessonsRemaining !== null) : [];
  const sizes = usePackageSizes(covMap, holders.map((c) => c.parentId));
  return useMemo(() => {
    const today = todayInSg();
    return new Map([...covMap].map(([id, c]) => [id, childLessonsBought(sizes, today, id, c)]));
  }, [sizes, covMap]);
}
