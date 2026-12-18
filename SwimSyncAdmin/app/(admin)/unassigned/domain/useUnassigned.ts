
import { useEffect, useRef, useState } from "react";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import type { ClassOption, Coach, Student } from "../types";
import * as repo from "../dao/unassigned.repo";
import { loadCoverage } from "../dao/unassigned.rpc";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { useStartsOn } from "@/components/StartsOnField";
import {
  filterStudents,
  toClassOptions,
  toCoaches,
  toStudents,
} from "./unassignedRows";

export function useUnassigned() {
  const [students, setStudents] = useState<Student[]>([]);
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState("");

  const [assignModal, setAssignModal] = useState<Student | null>(null);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(new Map());
  const [selectedCoachId, setSelectedCoachId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [confirmedTrialEnrol, setConfirmedTrialEnrol] = useState(false);
  const start = useStartsOn(selectedClassId || null);
  const classesFor = useRef("");

  useEffect(() => {
    loadStudents();
    loadCoaches();
  }, []);

  async function loadStudents() {
    setLoading(true);
    loadCoverage().then(({ data: cov }) => setCovMap(coverageByStudent(cov ?? [])));
    const { data, error } = await repo.loadUnassignedStudents();
    setLoadFailed(!!error);

    const { data: upcoming } = await repo.loadUpcomingTrials();
    const awaitingTrial = new Set(
      (upcoming ?? []).map((b) => b.student_id as string)
    );

    setStudents(toStudents(data ?? [], awaitingTrial));
    setLoading(false);
  }

  async function loadCoaches() {
    const { data } = await repo.loadCoaches();
    setCoaches(toCoaches(data ?? []));
  }

  async function loadClassesForCoach(coachId: string) {
    const { data } = await repo.loadClassesForCoach(coachId);
    if (coachId !== classesFor.current) return;
    setClassOptions(toClassOptions(data ?? []));
  }

  async function handleAssign() {
    if (!assignModal || !selectedClassId) return;
    if (start.holdForConfirmation()) return;
    setAssigning(true);
    setAssignError(null);

    const { data: liveTrial } = await repo.loadLiveTrial(assignModal.id);

    if ((liveTrial ?? []).length > 0 && !confirmedTrialEnrol) {
      setAssignError(
        `${assignModal.full_name} already has a trial booked for ${liveTrial![0].session_date}. ` +
          `They are expected at that lesson only — you do not need to assign them. ` +
          `Enrolling makes them expected EVERY week, and an unmarked lesson blocks invoicing. ` +
          `Press Assign again if you really mean to enrol them permanently.`
      );
      setConfirmedTrialEnrol(true);
      setAssigning(false);
      return;
    }

    const { error: enrolError } = await setEnrolmentStart(
      assignModal.id,
      selectedClassId,
      start.startsOnParam(),
      "add"
    );

    if (enrolError) {
      setAssignError(enrolError.message);
      setAssigning(false);
      return;
    }

    setAssignModal(null);
    setSelectedCoachId("");
    setSelectedClassId("");
    setConfirmedTrialEnrol(false);
    setAssigning(false);
    loadStudents();
  }

  function openAssign(student: Student) {
    setAssignModal(student);
    setSelectedCoachId("");
    setSelectedClassId("");
    setAssignError(null);
    start.reset();
  }

  function closeAssign() {
    setAssignModal(null);
    setConfirmedTrialEnrol(false);
    setAssignError(null);
  }

  function selectCoach(coachId: string) {
    classesFor.current = coachId;
    setSelectedCoachId(coachId);
    setSelectedClassId("");
    setClassOptions([]);
    if (coachId) void loadClassesForCoach(coachId);
  }

  const filtered = filterStudents(students, search);

  return {
    students,
    coaches,
    classOptions,
    loading,
    loadFailed,
    search,
    setSearch,
    assignModal,
    covMap,
    selectedCoachId,
    selectedClassId,
    setSelectedClassId,
    start,
    assigning,
    assignError,
    handleAssign,
    openAssign,
    closeAssign,
    selectCoach,
    filtered,
  };
}
