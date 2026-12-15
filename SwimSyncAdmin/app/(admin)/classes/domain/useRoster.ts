import { useMemo, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import {
  buildClassRoster,
  type RosterEnrolment,
  type RosterBooking,
} from "./classRoster";
import * as repo from "../dao/classes.repo";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow } from "../types";

export function useRoster(classes: ClassRow[]) {
  const [enrolments, setEnrolments] = useState<RosterEnrolment[]>([]);
  const [bookings, setBookings] = useState<RosterBooking[]>([]);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(new Map());

  async function loadRoster() {
    const today = todayInSg();
    rpc
      .studentPackageCoverage()
      .then(({ data: cov }) => setCovMap(coverageByStudent(cov ?? [])));
    const [{ data: enr, error: enrErr }, { data: bk, error: bkErr }] =
      await Promise.all([
        repo.loadEnrolments(),
        repo.loadUpcomingBookings(today),
      ]);

    if (enrErr || bkErr) {
      setRosterError((enrErr ?? bkErr)!.message);
      return;
    }
    setRosterError(null);

    setEnrolments(
      (enr ?? []).map((e) => ({
        class_id: e.class_id,
        is_active: e.is_active,
        enrolled_at: e.enrolled_at,
        student_id: e.student_id,
        full_name: e.students?.full_name ?? "—",
        level_label: e.students?.tenant_levels?.label ?? null,
        level_id: e.students?.level_id ?? null,
      }))
    );
    setBookings(
      (bk ?? []).map((b) => ({
        class_id: b.class_id,
        session_date: b.session_date,
        student_id: b.student_id,
        cancelled_at: b.cancelled_at ?? null,
        full_name: b.students?.full_name ?? "—",
        level_label: b.students?.tenant_levels?.label ?? null,
      }))
    );
  }

  const rosterByClass = useMemo(() => {
    const today = todayInSg();
    const map = new Map<string, ReturnType<typeof buildClassRoster>>();
    for (const c of classes) {
      map.set(c.id, buildClassRoster(enrolments, bookings, c.id, today));
    }
    return map;
  }, [classes, enrolments, bookings]);

  return { enrolments, bookings, rosterError, covMap, rosterByClass, loadRoster };
}
