import React, { useState, useCallback, useRef } from "react";
import { useAppStore } from "@/store/useAppStore";
import { todayInSg, dayOfWeekOf } from "@/lib/lessonDates";
import { locationChips } from "@/lib/locationFilter";
import { fetchCoach, fetchCoachClasses } from "../dao/coachClasses.repo";
import type { CoachClass } from "../types";
import { classesOf } from "./classesFormat";
import { groupByWeekday } from "./weekOrder";

export function useCoachClasses() {
  const session = useAppStore((s) => s.session);
  const [classes, setClasses] = useState<CoachClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [locationFilter, setLocationFilter] = useState<string>("");

  const locationOpts = React.useMemo(
    () => locationChips(classes.map((c) => ({ id: c.location_id, name: c.location_name }))),
    [classes]
  );

  const effLocationFilter = locationOpts.some((o) => o.id === locationFilter)
    ? locationFilter
    : "";
  const shown = React.useMemo(
    () =>
      effLocationFilter
        ? classes.filter((c) => c.location_id === effLocationFilter)
        : classes,
    [classes, effLocationFilter]
  );

  const todayDow = dayOfWeekOf(todayInSg());
  const groups = React.useMemo(
    () => groupByWeekday(shown, (c) => c.day_of_week, todayDow),
    [shown, todayDow]
  );

  const loadToken = useRef(0);

  const loadClasses = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);

    const { data: coach } = await fetchCoach(session);
    if (!current()) return;

    if (!coach) {
      setLoading(false);
      return;
    }

    const { data } = await fetchCoachClasses(coach.id);
    if (!current()) return;

    setClasses(classesOf(data));

    setLoading(false);
  }, [session]);

  return {
    classes,
    loading,
    setLocationFilter,
    locationOpts,
    effLocationFilter,
    groups,
    loadClasses,
  };
}
