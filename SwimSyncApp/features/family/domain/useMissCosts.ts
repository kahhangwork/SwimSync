import { useEffect, useState } from "react";
import { fetchMissCosts } from "../dao/family.rpc";
import type { Family, Lesson } from "../types";
import { schoolOf } from "./family";
import { checkedMisses, validRequest } from "./lessonEstimates";
import type { Miss } from "./missText";

type Costs = { hours: number | "unread" | null; failed: boolean; of: (l: Lesson) => Miss | null };

export function useMissCosts(family: Family, lessons: readonly Lesson[]): Costs {
  const first = lessons[0];
  const school = first ? schoolOf(family, first.cls.schoolId) : undefined;
  const rule = family.billing === "legacy" || !first
    ? school?.missHours ?? (first?.started ? school?.lastMissHours : null) ?? null
    : "unread";
  const asked = rule === null ? "" : lessons.map((l) => `${l.key}:${l.notice?.id ?? ""}`).join(",");
  const [answer, setAnswer] = useState<{ asked: string; family: Family | null; failed: boolean; hours: number | null; costs: ReadonlyMap<string, Miss> }>({ asked: "", family: null, failed: false, hours: null, costs: new Map() });

  useEffect(() => {
    if (!asked || family.refreshing) return;
    let alive = true;
    const fail = () => {
      if (alive) setAnswer({ asked, family, failed: true, hours: null, costs: new Map() });
    };
    if (family.billing === "unavailable" || (family.billing === "active" &&
        (!validRequest(lessons) || lessons.some((l) => l.childId !== first.childId || l.cls.schoolId !== first.cls.schoolId)))) return fail();
    async function read() {
      const { data, error } = await fetchMissCosts(first.childId, lessons.map((l) => l.cls.id), lessons.map((l) => l.date));
      if (error || !data || data.length < lessons.length) return fail();
      if (!alive) return;
      if (family.billing === "active") {
        const result = checkedMisses(lessons, data);
        if (!result) return fail();
        setAnswer({ asked, family, failed: false, ...result });
        return;
      }
      const costs = data.map((c): [string, Miss] => [
        `${first.childId}:${c.class_id}:${c.session_date}`,
        { cost: c.cost as Miss["cost"], deadline: c.deadline, told: c.told_in_time },
      ]);
      setAnswer({ asked, family, failed: false, hours: data.reduce<number | null>((most, c) => (c.notice_hours === null ? most : Math.max(most ?? 0, c.notice_hours)), null), costs: new Map(costs) });
    }
    read().catch(fail);
    return () => {
      alive = false;
    };
  }, [asked, family]);

  const current = answer.asked === asked && answer.family === family;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!current || family.billing !== "active") return;
    const now = Date.now();
    const deadlines = [...answer.costs.values()].flatMap((m) => m.deadline && m.told === null && m.cost !== "free" ? [Date.parse(m.deadline)] : []);
    const next = Math.min(...deadlines.filter((time) => time >= now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setTick((t) => t + 1), Math.min(next - now + 1, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [answer, current, family.billing, tick]);
  const hours = rule === "unread" && current && !answer.failed ? answer.hours : rule;
  return { hours, failed: hours !== null && current && answer.failed, of: (l) => (current ? (answer.costs.get(l.key) ?? null) : null) };
}
