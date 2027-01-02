import { useEffect, useState } from "react";
import type { CsvColumn } from "@/lib/csv";
import { todayInSg, expectedLessonDates } from "@/lib/lessonDates";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { choiceError, classChoices } from "@/lib/classChoices";
import { useServerTable } from "@/components/useServerTable";
import { bookMakeup, loadMakeupData, loadPackageCoverage } from "../dao/attendance.repo";
import { fetchAttendancePage, fetchAttendanceChoices } from "../dao/attendancePage.rpc";
import { mapMakeupData } from "./attendanceRows";
import { canBookMakeupFromRow, makeupHostChoices } from "./makeupFromAttendance";
import { STATUS_LABELS } from "../constants";
import type { AttendanceQuery, AttendanceRecord, AttendanceRow, MakeupClass } from "../types";

const initial: AttendanceQuery = {
  search: "", searchField: "student", filters: {}, sort: { key: "session_date", dir: "desc" },
  offset: 0, limit: 50,
};

const columns: CsvColumn<AttendanceRecord>[] = [
  { header: "Student", value: a => a.student_name },
  { header: "Class", value: a => a.class_title },
  { header: "Coach", value: a => [
    ...(a.coach_name ? [a.coach_name + (a.is_cover ? " (cover)" : "")] : []),
    ...a.shadow_coach_names.map(name => "+" + name + " (shadow)"),
  ].join("; ") },
  { header: "Date", value: a => a.session_date },
  { header: "Status", value: a => STATUS_LABELS[a.status] ?? a.status },
];

export function useAttendance() {
  const table = useServerTable(initial, fetchAttendancePage, fetchAttendanceChoices);
  const { query, page } = table;
  const [seedError, setSeedError] = useState(false);
  const [makeupClasses, setMakeupClasses] = useState<MakeupClass[]>([]);
  const [enrolmentSet, setEnrolmentSet] = useState<Set<string>>(new Set());
  const [ownClassesByStudent, setOwnClassesByStudent] = useState<Map<string, Set<string>>>(new Map());
  const [makeupRow, setMakeupRow] = useState<AttendanceRow | null>(null);
  const [mkHost, setMkHost] = useState("");
  const [mkDate, setMkDate] = useState("");
  const [mkBusy, setMkBusy] = useState(false);
  const [mkError, setMkError] = useState<string | null>(null);
  const [mkSuccess, setMkSuccess] = useState<string | null>(null);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(new Map());

  useEffect(() => {
    let current = true;
    setCovMap(new Map());
    if (page?.rows.length) {
      const ids = [...new Set(page.rows.map(row => row.student_id))];
      loadPackageCoverage(ids).then(cov => {
        if (current) setCovMap(coverageByStudent(cov));
      }).catch(() => { if (current) setCovMap(new Map()); });
    }
    return () => { current = false; };
  }, [page]);

  useEffect(() => {
    let current = true;
    loadMakeupData().then(({ classRows, enrolRows }) => {
      if (!current) return;
      const mapped = mapMakeupData(classRows, enrolRows);
      setMakeupClasses(mapped.makeupClasses);
      setEnrolmentSet(mapped.enrolmentSet);
      setOwnClassesByStudent(mapped.ownClassesByStudent);
    }).catch(() => { if (current) setSeedError(true); });
    return () => { current = false; };
  }, []);

  function canBookMakeup(a: AttendanceRow): boolean {
    return canBookMakeupFromRow(a.status, enrolmentSet.has(`${a.student_id}:${a.class_id}`));
  }

  const classColour = (id: string) => makeupClasses.find(c => c.id === id)?.colour;

  const makeupHosts = classChoices(makeupRow
    ? makeupHostChoices(
        makeupClasses,
        makeupRow.class_id,
        ownClassesByStudent.get(makeupRow.student_id) ?? new Set<string>()
      )
    : []);

  const ownClasses = ownClassesByStudent.get(makeupRow?.student_id ?? "");
  const makeupHomes = classChoices(makeupClasses.filter(c => ownClasses?.has(c.id)));
  const makeupHome = makeupHomes.find(c => c.id === makeupRow?.class_id);

  function makeupDatesFor(classId: string): string[] {
    const c = makeupClasses.find((x) => x.id === classId);
    if (!c) return [];
    const today = todayInSg();
    const shift = (days: number): string => {
      const [y, m, d] = today.split("-").map(Number);
      const t = new Date(Date.UTC(y, m - 1, d + days));
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
    };
    return expectedLessonDates(c.day_of_week, shift(-21), shift(70));
  }

  function openMakeup(a: AttendanceRow) {
    setMakeupRow(a);
    setMkHost("");
    setMkDate("");
    setMkError(null);
    setMkSuccess(null);
  }

  async function handleBookMakeup() {
    if (!makeupRow || !mkHost || !mkDate) return;
    const classError = choiceError(makeupHomes, makeupRow.class_id) || choiceError(makeupHosts, mkHost);
    if (classError) return setMkError(classError);
    setMkBusy(true);
    setMkError(null);
    const error = await bookMakeup({
      classId: mkHost,
      date: mkDate,
      studentId: makeupRow.student_id,
      homeClassId: makeupRow.class_id,
    });
    setMkBusy(false);
    if (error) {
      setMkError(error);
      return;
    }
    const name = makeupRow.student_name;
    setMakeupRow(null);
    setMkSuccess(
      `Make-up booked for ${name}. It now appears on the Make-ups page, where it ` +
        `stays until the coach marks it.`
    );
  }

  return {
    ...table, seedError, covMap, classColour, visible: page?.rows ?? [], mkSuccess,
    anyFilter: !!query.search.trim() || Object.values(query.filters).some(values => values?.length),
    handleExportCsv: () => table.exportAll(`attendance-${todayInSg()}.csv`, columns),
    setMkSuccess,
    makeupRow,
    makeupHome,
    makeupHosts,
    mkHost,
    mkDate,
    mkBusy,
    mkError,
    setMkHost,
    setMkDate,
    setMakeupRow,
    makeupDatesFor,
    openMakeup,
    handleBookMakeup,
    canBookMakeup,
  };
}

export type AttendanceState = ReturnType<typeof useAttendance>;
