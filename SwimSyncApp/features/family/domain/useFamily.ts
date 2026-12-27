import { useCallback, useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { todayInSg } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import {
  fetchChargeTerms, fetchClaims, fetchCreditNotes, fetchGradeScales, fetchHolidays, fetchFutureHolidays, fetchInvoices, fetchMakeups, fetchNotices,
  fetchPackages, fetchParent, fetchPastLessons, fetchProducts, fetchRewards, fetchSchools, fetchSessions,
  fetchSkillProgress, fetchTrials, PAST_LIMIT,
} from "../dao/family.repo";
import { fetchClassPrices, fetchLessonCoaches, fetchLiveBalances, fetchFamilyEstimates, fetchLessonBilling } from "../dao/family.rpc";
import { estimateAttendance, staleFamily } from "./lessonEstimates";
import type { Family } from "../types";
import { familyOf, studentsOf } from "./family";
import { firstDay, lastDay } from "./lessons";
import { toPayCount } from "./money";

type Answer<T> = { data: T | null; error: unknown };

function must<T>(answer: Answer<T>): T {
  if (answer.error || answer.data === null) throw new Error("a read failed");
  return answer.data;
}

async function readFamily(session: { id: string; fullName: string }): Promise<Family> {
  const today = todayInSg();
  const nowMins = nowMinutesInSg();
  const end = lastDay(today);
  const start = firstDay(today);
  const parent = must(await fetchParent(session));
  const students = studentsOf(parent);
  const ids = students.map((s) => s.id);
  const [schools, trials, makeups, notices, past, progress, claims, invoices, packages, balances, credits, rewards, prices] =
    await Promise.all([
      fetchSchools(parent.id),
      fetchTrials(ids, start),
      fetchMakeups(ids, start),
      fetchNotices(ids, start),
      fetchPastLessons(ids, today),
      fetchSkillProgress(ids),
      fetchClaims(parent.id),
      fetchInvoices(parent.id),
      fetchPackages(parent.id),
      fetchLiveBalances(parent.id),
      fetchCreditNotes(parent.id),
      fetchRewards(parent.id),
      fetchClassPrices(),
    ]);
  const schoolIds = [...new Set([...must(schools).filter((s) => s.is_active).map((s) => s.tenant_id), ...students.map((s) => s.tenant_id)])];
  const classIds = [
    ...new Set([
      ...students.flatMap((s) => s.student_class_enrolments.flatMap((e) => (e.is_active && e.classes ? [e.classes.id] : []))),
      ...[...must(trials), ...must(makeups)].flatMap((b) => (b.classes ? [b.classes.id] : [])),
    ]),
  ];
  const furthest = [end, ...[...must(trials), ...must(makeups)].map((b) => b.session_date)].sort().at(-1)!;
  const [sessions, holidays, scales, products, coaches, terms, mode] = await Promise.all([
    fetchSessions(classIds, start, furthest),
    fetchHolidays(schoolIds, start, furthest),
    fetchGradeScales(schoolIds),
    fetchProducts(schoolIds),
    fetchLessonCoaches(must(past).map((s) => s.id)),
    fetchChargeTerms(schoolIds),
    fetchLessonBilling(),
  ]);
  const family = familyOf(
    {
      parent,
      schools: must(schools),
      trials: must(trials),
      makeups: must(makeups),
      notices: must(notices),
      holidays: must(holidays),
      sessions: must(sessions),
      past: must(past),
      coaches: coaches.error ? [] : coaches.data,
      prices: must(prices),
      pastLimit: PAST_LIMIT,
      scales: must(scales),
      progress: must(progress),
      claims: must(claims),
      invoices: must(invoices),
      packages: must(packages),
      balances: must(balances),
      products: must(products),
      terms: terms.error ? null : terms.data,
      credits: must(credits),
      rewards: rewards.error ? null : rewards.data,
    },
    today,
    nowMins,
    session.fullName,
    mode.error || typeof mode.data !== "boolean" ? "unavailable" : mode.data ? "active" : "legacy"
  );
  if (family.billing === "legacy") return family;
  const estimated = family.billing === "unavailable"
    ? { ...staleFamily(family), holidaysUnavailable: must(holidays).some(h => h.holiday_date >= today) }
    : await estimateAttendance(family, fetchFamilyEstimates, fetchFutureHolidays);
  if (!estimated.holidaysUnavailable) return estimated;
  const uncertain = new Set(must(holidays).map(h => h.tenant_id + ":" + h.holiday_date));
  return {
    ...estimated,
    upcoming: estimated.upcoming.filter(lesson => lesson.kind !== "class" || !uncertain.has(lesson.cls.schoolId + ":" + lesson.date)),
  };
}

let asked = 0;
let shown = 0;

export function useFamily() {
  const session = useAppStore((s) => s.session);
  const setPaymentsDue = useAppStore((s) => s.setPaymentsDue);
  const [family, setFamily] = useState<Family | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);

  const load = useCallback(async (): Promise<boolean> => {
    if (!session) return false;
    const mine = ++turn.current;
    const ask = ++asked;
    setFamily((current) => current?.billing === "active" ? { ...staleFamily(current), refreshing: true } : current);
    try {
      const next = await readFamily(session);
      if (mine !== turn.current) return true;
      setFamily(next);
      setFailed(false);
      if (ask > shown && useAppStore.getState().session?.id === session.id) {
        shown = ask;
        setPaymentsDue(toPayCount(next.bills));
      }
      return true;
    } catch {
      if (mine === turn.current) {
        setFamily(current => current?.refreshing ? { ...current, refreshing: false } : current);
        setFailed(true);
      }
      return false;
    }
  }, [session, setPaymentsDue]);

  return { session, family, failed, load };
}

export type FamilyLoad = ReturnType<typeof useFamily>;
