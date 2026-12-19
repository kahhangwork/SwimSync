
import { useEffect, useState } from "react";
import { useDebouncedValue } from "@/components/useDebouncedValue";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/students.repo";
import { DEFAULT_STATUS_FILTER, ROW_LIMIT } from "../constants";
import type { SearchField, StudentRow } from "../types";
import { countLessons, toStudentRow } from "./studentRows";
import { toTotals, type StudentTotals } from "./studentScope";

export function useStudentList() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("student");
  const debouncedSearch = useDebouncedValue(search);
  const [capped, setCapped] = useState(false);
  const [totals, setTotals] = useState<StudentTotals | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS_FILTER);
  const [lowOnly, setLowOnly] = useState(false);
  const [unclaimedOnly, setUnclaimedOnly] = useState(false);

  const load = useGuardedLoad(async (isStale) => {
    const term = search.trim();

    const { data, error } = await repo.fetchStudents(term, searchField);
    const [{ data: att }, active, inactive] = await Promise.all([
      repo.fetchAttendanceStudentIds(),
      repo.countStudents(true),
      repo.countStudents(false),
    ]);
    const lessonCount = countLessons(att as { student_id: string }[] | null);

    if (isStale()) return;
    setTotals(toTotals(active, inactive));
    if (error) {
      setStudents([]);
      setLoadError(error.message);
      setCapped(false);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setCapped((data ?? []).length >= ROW_LIMIT);
    setStudents((data ?? []).map((s) => toStudentRow(s, lessonCount)));
    setLoading(false);
  });

  useEffect(() => {
    void load();
  }, [debouncedSearch, searchField]);

  return {
    students,
    loading,
    loadError,
    capped,
    search,
    setSearch,
    totals,
    searchField,
    setSearchField,
    statusFilter,
    setStatusFilter,
    lowOnly,
    setLowOnly,
    unclaimedOnly,
    setUnclaimedOnly,
    load,
  };
}
