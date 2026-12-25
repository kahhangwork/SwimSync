import { useEffect, useState } from "react";
import { fetchMissCosts } from "../dao/family.rpc";
import type { Family, Lesson } from "../types";
import { schoolOf } from "./family";
import type { Miss } from "./missText";

type Costs = { hours: number | null; failed: boolean; of: (l: Lesson) => Miss | null };

export function useMissCosts(family: Family, lessons: readonly Lesson[]): Costs {
  const first = lessons[0];
  const school = first ? schoolOf(family, first.cls.schoolId) : undefined;
  const hours = school?.missHours ?? (first?.started ? school?.lastMissHours : null) ?? null;
  const asked = hours === null ? "" : lessons.map((l) => `${l.key}:${l.notice?.id ?? ""}`).join(",");
  const [answer, setAnswer] = useState<{ asked: string; family: Family | null; failed: boolean; costs: ReadonlyMap<string, Miss> }>({ asked: "", family: null, failed: false, costs: new Map() });

  useEffect(() => {
    if (!asked) return;
    let alive = true;
    const fail = () => {
      if (alive) setAnswer({ asked, family, failed: true, costs: new Map() });
    };
    fetchMissCosts(first.childId, lessons.map((l) => l.cls.id), lessons.map((l) => l.date)).then(({ data, error }) => {
      if (error || !data) return fail();
      if (!alive) return;
      const costs = data.map((c): [string, Miss] => [
        `${first.childId}:${c.class_id}:${c.session_date}`,
        { cost: c.cost as Miss["cost"], deadline: c.deadline, told: c.told_in_time },
      ]);
      setAnswer({ asked, family, failed: false, costs: new Map(costs) });
    }, fail);
    return () => {
      alive = false;
    };
  }, [asked, family]);

  const current = answer.asked === asked && answer.family === family;
  return { hours, failed: hours !== null && current && answer.failed, of: (l) => (current ? (answer.costs.get(l.key) ?? null) : null) };
}
