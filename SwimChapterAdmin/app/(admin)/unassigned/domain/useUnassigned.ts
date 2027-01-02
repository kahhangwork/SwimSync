import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useServerTable } from "@/components/useServerTable";
import type { ClassOption, Coach, QueueColumn, QueueQuery, QueueSummary, Student } from "../types";
import * as repo from "../dao/unassigned.repo";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { useStartsOn } from "@/components/StartsOnField";
import { toClassOptions, toCoaches } from "./unassignedRows";

const initial: QueueQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "full_name", dir: "asc" }, offset: 0, limit: 50,
};

const paymentDenied = "Payment access changed. Retry without Payment sorting or filters.";

async function readQueue(query: QueueQuery) {
  try {
    return await repo.fetchQueuePage(query);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "42501" &&
      (query.sort.key === "payment" || "payment" in query.filters)) throw new Error(paymentDenied);
    throw error;
  }
}

export function useUnassigned() {
  const [canSeePayment, setCanSeePayment] = useState(false);
  const [filterRevision, setFilterRevision] = useState(0);
  const choices = useCallback(async (query: QueueQuery, column: QueueColumn) => {
    function invalidate() {
      setCanSeePayment(false);
      setFilterRevision(previous => previous + 1);
    }
    try {
      const result = await repo.fetchQueueChoices(query, column);
      if (canSeePayment && !result.summary.canSeePayment) invalidate();
      return result;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "42501") invalidate();
      throw error;
    }
  }, [canSeePayment]);
  const list = useServerTable<Student, QueueColumn, QueueColumn, "all", QueueSummary>(
    initial, readQueue, choices,
  );
  const { reload } = list;
  function retry() {
    if (list.error !== paymentDenied) return reload();
    const filters = { ...list.query.filters };
    delete filters.payment;
    list.change({ filters, sort: list.query.sort.key === "payment" ? initial.sort : list.query.sort });
  }

  useLayoutEffect(() => {
    if (filterRevision) reload();
  }, [filterRevision, reload]);
  useLayoutEffect(() => {
    if (list.page || list.error) setCanSeePayment(list.page?.summary?.canSeePayment === true);
  }, [list.page, list.error]);

  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  const [assignModal, setAssignModal] = useState<Student | null>(null);
  const [selectedCoachId, setSelectedCoachId] = useState("");
  const [selectedClassId, setClassId] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [confirmedTrial, setConfirmedTrial] = useState<{ id: string; class_id: string; session_date: string } | null>(null);
  const start = useStartsOn(selectedClassId || null);
  const saving = useRef(false);

  useEffect(() => {
    async function loadCoaches() {
      const { data } = await repo.loadCoaches();
      setCoaches(toCoaches(data ?? []));
    }
    void loadCoaches();
  }, []);

  async function handleAssign() {
    if (!assignModal || !selectedClassId || saving.current || start.holdForConfirmation()) return;
    saving.current = true;
    setAssigning(true);
    setAssignError(null);
    setConfirmedTrial(null);
    try {
      const { data: liveTrial, error } = await repo.loadLiveTrial(assignModal.id);
      if (error || !liveTrial) {
        setAssignError("Could not check for a booked trial. Please try again.");
        return;
      }
      const trial = liveTrial[0];
      if (trial && (trial.id !== confirmedTrial?.id || trial.class_id !== confirmedTrial.class_id ||
        trial.session_date !== confirmedTrial.session_date)) {
        setAssignError(
          `${assignModal.full_name} already has a trial booked for ${trial.session_date}. ` +
            `They are expected at that lesson only — you do not need to assign them. ` +
            `Enrolling makes them expected EVERY week, and an unmarked lesson blocks invoicing. ` +
            `Press Confirm Assignment again if you really mean to enrol them permanently.`
        );
        setConfirmedTrial(trial);
        return;
      }
      const { error: enrolError } = await setEnrolmentStart(
        assignModal.id, selectedClassId, start.startsOnParam(), "add"
      );
      if (enrolError) {
        setAssignError(enrolError.message);
        return;
      }
      setAssignModal(null);
      selectCoach("");
      reload();
    } catch (cause) {
      setAssignError(cause instanceof Error ? cause.message : "Could not assign this child. Please try again.");
    } finally {
      saving.current = false;
      setAssigning(false);
    }
  }

  function openAssign(student: Student) {
    if (saving.current) return;
    setAssignModal(student);
    selectCoach("");
    start.reset();
  }

  function closeAssign() {
    if (saving.current) return;
    setAssignModal(null);
    selectCoach("");
  }

  function setSelectedClassId(id: string) {
    setClassId(id);
    setConfirmedTrial(null);
    setAssignError(null);
  }

  const loadClasses = useGuardedLoad(async (isStale, coachId: string) => {
    if (!coachId) return;
    try {
      const { data, error } = await repo.loadClassesForCoach(coachId);
      if (isStale()) return;
      if (error) throw error;
      setClassOptions(toClassOptions(data ?? []));
    } catch {
      if (!isStale()) setAssignError("Could not load classes. Please choose the coach again.");
    }
  });

  function selectCoach(coachId: string) {
    setSelectedCoachId(coachId);
    setSelectedClassId("");
    setClassOptions([]);
    void loadClasses(coachId);
  }

  return {
    list, retry, paymentError: list.error === paymentDenied ? paymentDenied : null, canSeePayment, filterRevision, coaches, classOptions, assignModal,
    selectedCoachId, selectedClassId, setSelectedClassId, start, assigning, assignError,
    handleAssign, openAssign, closeAssign, selectCoach,
  };
}
