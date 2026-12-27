import { useEffect, useState } from "react";
import { fetchHolidayClasses } from "../dao/holidays.repo";
import type { HolidayClass } from "@/lib/holidayClasses";

export function useHolidayClasses(school: string, date: string) {
  const [rows, setRows] = useState<HolidayClass[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<"void" | "restore">("void");
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    fetchHolidayClasses(school, date).then(data => {
      if (!active) return;
      setRows(data);
      if (!data.some(row => row.can_void)) setAction("restore");
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [school, date]);

  return { rows, failed, action, setAction, chosen, setChosen };
}
