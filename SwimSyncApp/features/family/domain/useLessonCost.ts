import { useEffect, useState } from "react";
import { formatSgd } from "@/lib/money";
import { MISSED_LESSON } from "../constants";
import type { PastLesson } from "../types";
import { fetchLessonInvoice, fetchLessonPackage, fetchMissDecision } from "../dao/family.repo";
import { isCharged, monthName } from "./format";

export function useLessonCost(lesson: PastLesson, names: ReadonlyMap<string, string>, today: string): string {
  const { sessionId, childId, status } = lesson;
  const [cost, setCost] = useState("Loading…");

  useEffect(() => {
    let alive = true;
    const say = (text: string) => {
      if (alive) setCost(text);
    };
    async function read() {
      const [invoice, pack, miss] = await Promise.all([
        fetchLessonInvoice(sessionId, childId),
        fetchLessonPackage(sessionId, childId),
        status === "absent" ? fetchMissDecision(sessionId, childId) : { data: [], error: null },
      ]);
      if (invoice.error || pack.error || miss.error) return say("Could not be loaded");
      const line = invoice.data[0];
      const used = pack.data[0] ?? line?.package_applications.find((a) => a.reversed_at === null);
      const whose = (a: { parent_packages: { student_id: string | null } | null }) => {
        const owner = a.parent_packages?.student_id;
        return `${owner ? `${names.get(owner) ?? "your child"}'s` : "your"} package`;
      };
      if (used) return say(`1 lesson from ${whose(used)}`);
      const returned = line?.package_applications[0];
      if (returned && !isCharged(status)) return say(`1 lesson given back to ${whose(returned)}`);
      if (line && Number(line.amount) > 0) {
        const month = line.invoices?.billing_month;
        const off = Number(line.referral_discount);
        const billed = `${formatSgd(Number(line.amount) - off)}${off > 0 ? ` after ${formatSgd(off)} referral discount` : ""}${month ? `, on ${monthName(month, today)}'s invoice` : ""}`;
        const back = Number(line.credit_notes.find((c) => c.status !== "reversed")?.amount ?? 0);
        return say(back > 0 ? `${billed}. ${formatSgd(back)} given back as credit` : billed);
      }
      if (!isCharged(status) && miss.data[0]?.reason !== "charged_adhoc") return say(MISSED_LESSON.charge);
      return say(lesson.date.slice(0, 7) === today.slice(0, 7) ? `On ${monthName(lesson.date, today)}'s invoice` : "Not on an invoice");
    }
    setCost("Loading…");
    read().catch(() => say("Could not be loaded"));
    return () => {
      alive = false;
    };
  }, [sessionId, childId, status]);

  return cost;
}
