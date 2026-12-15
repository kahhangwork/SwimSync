import { useState, useCallback } from "react";
import { useLocalSearchParams } from "expo-router";
import { ageFromDob } from "@/lib/lessonDates";
import {
  coverageByStudent,
  type StudentCoverage,
} from "@/lib/packageCoverage";
import type { GradeLevel } from "@/lib/skillProgress";
import {
  fetchStudentProfile,
  fetchParentLink,
  fetchOutstandingInvoices,
  fetchParentBalances,
  fetchGradeScale,
  fetchSkillProgress,
  fetchPackageOwner,
} from "../dao/childProfile.repo";
import { fetchPackageCoverage } from "../dao/childProfile.rpc";
import type { ChildDetail } from "../types";
import { classesOf, outstandingOf, creditOf, childDetailOf } from "./childFormat";

export function useChildProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [child, setChild] = useState<ChildDetail | null>(null);
  const [coverage, setCoverage] = useState<StudentCoverage | undefined>(
    undefined
  );
  const [loading, setLoading] = useState(true);

  const loadChild = useCallback(async () => {
    setLoading(true);

    fetchPackageCoverage()
      .then(async ({ data: cov }) => {
        const c = coverageByStudent(cov ?? []).get(String(id));
        if (!c?.packageId) return setCoverage(c);
        const { data: owner } = await fetchPackageOwner(c.packageId);
        setCoverage({ ...c, own: !!owner?.student_id && owner.student_id === String(id) });
      });

    const { data: student } = await fetchStudentProfile(id);

    if (!student) {
      setLoading(false);
      return;
    }

    const classes = classesOf(student);

    const { data: parentStudentLink } = await fetchParentLink(id);

    let outstandingAmount = 0;
    let creditBalance = 0;

    if (parentStudentLink) {
      const tenantId = student.tenant_id;

      const { data: invoices } = await fetchOutstandingInvoices(
        parentStudentLink.parent_id,
        tenantId
      );

      outstandingAmount = outstandingOf(invoices);

      const { data: parentRecord } = await fetchParentBalances(
        parentStudentLink.parent_id,
        tenantId
      );

      creditBalance = creditOf(parentRecord);
    }

    const [{ data: scaleRows }, { data: progressRows }] = await Promise.all([
      fetchGradeScale(student.tenant_id),
      fetchSkillProgress(id),
    ]);

    setChild(
      childDetailOf(
        student,
        classes,
        scaleRows as GradeLevel[] | null,
        progressRows,
        outstandingAmount,
        creditBalance
      )
    );

    setLoading(false);
  }, [id]);

  const age = ageFromDob(child?.date_of_birth ?? null);

  return { child, coverage, loading, loadChild, age };
}
