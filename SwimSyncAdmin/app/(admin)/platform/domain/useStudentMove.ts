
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
const [search, setSearch] = useState("");
const [students, setStudents] = useState<StudentRow[]>([]);
const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(
  new Map()
);
const [moving, setMoving] = useState<string | null>(null);
const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
const [moveNonce, setMoveNonce] = useState(0);

async function handleSearch() {
  setMessage(null);
  if (!search.trim()) {
    setStudents([]);
    return;
  }
  const { data } = await searchStudents(search);
  setStudents((data ?? []) as StudentRow[]);
  studentPackageCoverage().then(({ data: cov }) =>
    setCovMap(coverageByStudent(cov ?? []))
  );
}

async function handleMove(studentId: string, tenantId: string) {
  if (moving !== null || pendingMove !== null) return;
  setMoving(studentId);
  const student = students.find((s) => s.id === studentId);
  const oldTenantId = student?.tenant_id ?? null;
  const oldTenantName =
    tenants.find((t) => t.tenant_id === oldTenantId)?.display_name ??
    "the old business";
  const newTenantName =
    tenants.find((t) => t.tenant_id === tenantId)?.display_name ??
    "the new business";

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
    studentName: student?.full_name ?? "this child",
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
  setPendingMove(null);
  setMoving(studentId);
  setMessage(null);
  const { error } = await reassignStudentTenant(studentId, tenantId, shown);
  setMoving(null);
  setMoveNonce((n) => n + 1);
  if (error) {
    setMessage(`Could not move: ${error.message}`);
    return;
  }
  await handleSearch();
  setMessage(
    "Moved. Any active class enrolment was closed — the new business needs to assign them a class."
  );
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
    moving,
    moveNonce,
    pendingMove,
    handleSearch,
    handleMove,
    doMove,
    cancelMove,
  };
}
