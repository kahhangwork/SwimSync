import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  buildCalendarLessons,
  locationOptions,
  rangeForView,
} from "@/lib/calendarLessons";
import { todayInSg } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { markableWindowStart } from "@/lib/attendanceWindow";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import {
  loadCalendarData,
  fetchMarkableFloor,
  fetchUnmarkedLessonCount,
  type CalendarData,
} from "../dao/lessons.repo";
import { lessonView } from "./lessonRows";

export type LessonsMode = "week" | "needs";

export type SetParams = (
  next: Partial<{ mode: LessonsMode; date: string; location: string; coach: string }>
) => void;

export function useLessons() {
  const router = useRouter();
  const params = useSearchParams();
  const modeParam = params.get("mode");
  const dateParam = params.get("date");
  const asked: LessonsMode | null =
    modeParam === "needs" ? "needs" : modeParam === "week" || dateParam ? "week" : null;
  const [opening, setOpening] = useState<LessonsMode | null>(null);
  const mode = asked ?? opening ?? "week";
  const deciding = !asked && !opening;
  const anchor = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayInSg();
  const location = params.get("location") ?? "";
  const coach = params.get("coach") ?? "";

  const setParams: SetParams = (next) => {
    const q = new URLSearchParams(params.toString());
    const merged = { mode, date: anchor, location, coach, ...next };
    q.set("mode", merged.mode);
    q.set("date", merged.date);
    if (merged.location) q.set("location", merged.location);
    else q.delete("location");
    if (merged.coach) q.set("coach", merged.coach);
    else q.delete("coach");
    router.replace(`/lessons?${q.toString()}`);
  };

  const today = todayInSg();
  const nowMinutes = nowMinutesInSg();

  const [floor, setFloor] = useState<string | null>(null);
  const [floorTick, setFloorTick] = useState(0);
  useEffect(() => {
    let stale = false;
    fetchMarkableFloor().then((f) => {
      if (!stale) setFloor(f);
    });
    return () => {
      stale = true;
    };
  }, [floorTick, today]);

  const range = useMemo(() => {
    if (mode === "needs") return { from: markableWindowStart(today, floor), to: today };
    return rangeForView("week", anchor);
  }, [mode, anchor, today, floor]);

  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (deciding) return;
    let stale = false;
    setLoading(true);
    setError(null);
    loadCalendarData(range).then((res) => {
      if (stale) return;
      if (res.ok) setData(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      stale = true;
    };
  }, [deciding, range.from, range.to]);

  const { tenantId, perms } = usePermissions();
  const [backlogCount, setBacklogCount] = useState<number | null>();
  useEffect(() => {
    let stale = false;
    fetchUnmarkedLessonCount(tenantId).then((n) => {
      if (!stale) setBacklogCount(n);
    });
    return () => {
      stale = true;
    };
  }, [tenantId, floorTick, data]);

  useEffect(() => {
    if (asked) setOpening(null);
    else if (backlogCount !== undefined) setOpening((was) => was ?? (backlogCount ? "needs" : "week"));
  }, [asked, backlogCount]);

  const all = useMemo(
    () => (data ? buildCalendarLessons({ range, today, nowMinutes, ...data }) : []),
    [data, range, today, nowMinutes]
  );
  const lessons = useMemo(() => lessonView({ all, mode, location, coach }), [all, mode, location, coach]);
  const locations = useMemo(() => locationOptions(data?.classes ?? []), [data]);

  return {
    deciding,
    mode,
    anchor,
    location,
    coach,
    setParams,
    bumpFloor: () => setFloorTick((t) => t + 1),
    today,
    range,
    loading,
    error,
    lessons,
    backlogCount,
    markFrom: can(perms, "operations", "edit") ? markableWindowStart(today, floor) : null,
    locations,
    coachOptions: data?.coachOptions ?? [],
  };
}
