
import { useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "@/components/useDebouncedValue";
import * as repo from "../dao/students.repo";
import { DEFAULT_STATUS_FILTER, ROW_LIMIT } from "../constants";
import type { SearchField, StudentRow } from "../types";
import { countLessons, toStudentRow } from "./studentRows";

export function useStudentList() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchField, setSearchField] = useState<SearchField>("student");
  const debouncedSearch = useDebouncedValue(search);
  const [capped, setCapped] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS_FILTER);
  const [lowOnly, setLowOnly] = useState(false);
  const [unclaimedOnly, setUnclaimedOnly] = useState(false);

  async function load() {
    const seq = ++loadSeq.current;
    const term = search.trim();

    const { data, error } = await repo.fetchStudents(term, searchField);
    const { data: att } = await repo.fetchAttendanceStudentIds();
    const lessonCount = countLessons(att as { student_id: string }[] | null);

    if (seq !== loadSeq.current) return;
    if (error) {
      setLoadError(error.message);
      setCapped(false);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setCapped((data ?? []).length >= ROW_LIMIT);
    setStudents((data ?? []).map((s) => toStudentRow(s, lessonCount)));
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, searchField]);

  return {
    students,
    loading,
    loadError,
    capped,
    search,
    setSearch,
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
