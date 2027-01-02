
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useState } from "react";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import {
  activeClassesForStudent,
  familyCreditAt,
  parentLinksForStudent,
  parentsWithAnotherChildAt,
  searchStudents,
} from "../dao/platform.repo";
import {
  reassignStudentTenant,
  studentPackageCoverage,
} from "../dao/platform.rpc";
import { creditAfterMove } from "./moveStudentWarning";
import type { PendingMove, StudentRow, TenantRow } from "../types";

export function useStudentMove(
  tenants: TenantRow[],
  setMessage: (m: string | null) => void
) {
  const [search, setTerm] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(
    new Map()
  );
  const [moving, setMoving] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [moveNonce, setMoveNonce] = useState(0);

  const [coverageError, setCoverageError] = useState(false);

  const findStudents = useGuardedLoad(async (isStale, term: string, moved = false) => {
    setStudents([]);
    setCovMap(new Map());
    setCoverageError(false);
    setMessage(null);
    if (!term) return;
    try {
      const { data, error } = await searchStudents(term);
      if (isStale()) return;
      if (error || !data) throw new Error();
      setStudents(data as StudentRow[]);
      if (moved) setMessage("Moved. Any active class enrolment was closed — the new business needs to assign them a class.");
      else if (!data.length) setMessage("No students matched.");
      if (!data.length) return;
      async function labels(ids: string[]) {
        try {
          const coverage = await studentPackageCoverage(ids);
          if (isStale()) return;
          if (coverage.error || !coverage.data) throw new Error();
          setCovMap(coverageByStudent(coverage.data));
        } catch {
          if (!isStale()) setCoverageError(true);
        }
      }
      void labels(data.map(row => row.id));
    } catch {
      if (!isStale()) setMessage(moved ? "Moved. Search again to refresh students." : "Could not search students. Please try again.");
    }
  });

  function setSearch(value: string) {
    if (moving || pendingMove) return;
    setTerm(value);
    void findStudents("");
  }

  async function handleSearch() {
    if (!moving && !pendingMove) await findStudents(search.trim());
  }

  async function handleMove(studentId: string, tenantId: string) {
    if (moving !== null || pendingMove !== null) return;
    const student = students.find((s) => s.id === studentId);
    if (!student || student.tenant_id === tenantId || !tenants.some(t => t.tenant_id === tenantId)) return;
    setMoving(studentId);
    const oldTenantId = student.tenant_id ?? null;
    const businessName = (id: string, fallback: string) => {
      const t = tenants.find(t => t.tenant_id === id);
      if (!t) return fallback;
      return tenants.some(other => other.tenant_id !== id && other.display_name === t.display_name)
        ? t.display_name + " · " + t.join_code : t.display_name;
    };
    const oldTenantName = businessName(oldTenantId, "the old business");
    const newTenantName = businessName(tenantId, "the new business");

    const { data: enrolments, error: enrolErr } =
      await activeClassesForStudent(studentId);
    const classTitles = enrolErr
      ? null
      : (enrolments ?? []).map((e) => e.classes?.title ?? "a class");

    let credit = 0;
    let strandedCredit = 0;
    let checkFailed = false;
    if (oldTenantId) {
      const { data: links, error: linkErr } = await parentLinksForStudent(studentId);
      if (linkErr) checkFailed = true;
      const parentIds = (links ?? []).map((l) => l.parent_id);
      if (!checkFailed && parentIds.length > 0) {
        const { data: bal, error: balErr } = await familyCreditAt(
          oldTenantId,
          parentIds
        );
        const { data: staying, error: stayErr } = await parentsWithAnotherChildAt(
          oldTenantId,
          parentIds,
          studentId
        );
        if (balErr || stayErr) checkFailed = true;
        else
          ({ credit, strandedCredit } = creditAfterMove(
            bal ?? [],
            new Set((staying ?? []).map((l) => l.parent_id))
          ));
      }
    }

    setMoving(null);
    setPendingMove({
      studentId,
      tenantId,
      studentName: students.some(other => other.id !== student.id && other.full_name === student.full_name)
        ? student.full_name + " · " + student.id : student.full_name,
      oldTenantName,
      newTenantName,
      classTitles,
      credit,
      strandedCredit,
      checkFailed,
      shown: {
        from_tenant_id: oldTenantId,
        enrolment_ids: enrolErr ? null : (enrolments ?? []).map((e) => e.id),
        credit: checkFailed ? null : credit,
        stranded_credit: checkFailed ? null : strandedCredit,
      },
    });
  }

  async function doMove({ studentId, tenantId, shown }: PendingMove) {
    if (!pendingMove || pendingMove.studentId !== studentId || pendingMove.tenantId !== tenantId || moving) return;
    setPendingMove(null);
    setMoving(studentId);
    setMessage(null);
    try {
      const { error, status } = await reassignStudentTenant(studentId, tenantId, shown);
      if (status === 0 || status === 408 || status >= 500) throw new Error();
      if (error) {
        setMessage(`Could not move: ${error.message}`);
        return;
      }
      await findStudents(search.trim(), true);
    } catch {
      await findStudents("");
      setMessage("Could not confirm the move. Search again before trying to move the child.");
    } finally {
      setMoving(null);
      setMoveNonce(n => n + 1);
    }
  }

  function cancelMove() {
    setPendingMove(null);
    setMoveNonce((n) => n + 1);
  }

  return {
    search,
    setSearch,
    students,
    covMap,
    coverageError,
    moving,
    moveNonce,
    pendingMove,
    handleSearch,
    handleMove,
    doMove,
    cancelMove,
  };
}
