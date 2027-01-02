import { useMemo, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { readTableRows } from "@/lib/readTableRows";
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

  const { perms } = usePermissions();
  const packages = can(perms, "packages", "view");
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [coverageError, setCoverageError] = useState(false);

  const loadRoster = useGuardedLoad(async isStale => {
    const today = todayInSg();
    setLoading(true);
    setRosterError(null);
    setCoverageError(false);
    try {
      const [enr, bk, coverage] = await Promise.all([
        readTableRows(repo.loadEnrolments, row => row.id),
        readTableRows((from, to) => repo.loadUpcomingBookings(today, from, to), row => row.id),
        packages ? readTableRows(rpc.studentPackageCoverage, row => row.student_id).catch(() => null) : [],
      ]);
      if (isStale()) return;
      setLoaded(true);
      setCoverageError(coverage === null);
      setCovMap(coverageByStudent(coverage));
      setEnrolments(
        enr.map((e) => ({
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
        bk.map((b) => ({
          class_id: b.class_id,
          session_date: b.session_date,
          student_id: b.student_id,
          cancelled_at: b.cancelled_at ?? null,
          full_name: b.students?.full_name ?? "—",
          level_label: b.students?.tenant_levels?.label ?? null,
        }))
      );
    } catch (cause) {
      if (isStale()) return;
      setLoaded(false);
      setCovMap(new Map());
      setBookings([]);
      setEnrolments([]);
      setRosterError(cause instanceof Error ? cause.message : "Please try again.");
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  const rosterByClass = useMemo(() => {
    const today = todayInSg();
    const map = new Map<string, ReturnType<typeof buildClassRoster>>();
    for (const c of classes) {
      map.set(c.id, buildClassRoster(enrolments, bookings, c.id, today));
    }
    return map;
  }, [classes, enrolments, bookings]);

  return { enrolments, bookings, rosterError, pending: loading && !loaded, coverageError: packages && coverageError,
    covMap: packages ? covMap : new Map<string, StudentCoverage>(), rosterByClass, loadRoster };
}
