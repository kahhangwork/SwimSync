import { useEffect, useState } from "react";
import { formatSgd } from "@/lib/money";
import { MISSED_LESSON } from "../constants";
import type { Family, PastLesson } from "../types";
import { fetchLessonFunding } from "../dao/family.rpc";
import { fetchLessonInvoice, fetchLessonPackage, fetchMissDecision } from "../dao/family.repo";
import { isCharged, monthName } from "./format";

export function useLessonCost(lesson: PastLesson, family: Family): string {
  const { sessionId, childId, status } = lesson;
  const [answer, setAnswer] = useState<{ lesson: PastLesson; family: Family; cost: string }>();

  useEffect(() => {
    let alive = true;
    const say = (text: string) => {
      if (alive) setAnswer({ lesson, family, cost: text });
    };
    async function read() {
      const { today, billing } = family;
      const unavailable = "Could not be loaded";
      if (family.refreshing) return say("Checking cost…");
      if (billing === "unavailable") return say(unavailable);
      let funding: string | null = null;
      if (billing === "active") {
        const { data, error } = await fetchLessonFunding(childId, sessionId);
        if (!alive) return;
        if (error || !data) {
          if (error?.code === "42501" && ["cancelled_coach", "cancelled_rain", "holiday", "trial_free"].includes(status)) {
            return say(MISSED_LESSON.charge);
          }
          return say(unavailable);
        }
        funding = data;
        if (funding === "waived") return say("Charge waived");
        if (funding === "check_payment") return say("Ask the school whether your payment covered this lesson.");
        if (funding === "settled") return say("Settled separately with the school");
        if (funding === "free") return say(MISSED_LESSON.charge);
        if (funding === "invoice") return say(`Individual lesson, due on ${monthName(lesson.date, today)}'s invoice`);
        if (funding === "closed" && status === "absent") {
          const decision = await fetchMissDecision(sessionId, childId);
          if (decision.error || decision.data?.length !== 1) return say(unavailable);
          const reason = decision.data[0].reason;
          if (["setting_off", "notice_in_time", "marked_early", "dated_package", "package_ended", "lesson_cancelled", "trial", "no_parent"].includes(reason)) return say(MISSED_LESSON.charge);
          if (reason !== "charged_adhoc") return say(unavailable);
          funding = "reported_late";
        }
        if (funding === "closed" && !isCharged(status)) return say(MISSED_LESSON.charge);
        if (funding === "reported_late" || funding === "closed") return say("Recorded after billing. Ask the school about this charge.");
        if (funding !== "funded" && funding !== "invoiced") return say(unavailable);
      }
      const [invoice, pack, miss] = await Promise.all([
        fetchLessonInvoice(sessionId, childId),
        fetchLessonPackage(sessionId, childId),
        billing === "legacy" && status === "absent" ? fetchMissDecision(sessionId, childId) : { data: [], error: null },
      ]);
      if (invoice.error || pack.error || miss.error) return say("Could not be loaded");
      const line = invoice.data[0];
      if (funding && (invoice.data.length > 1 || pack.data.length > 1 || (funding === "invoiced" && !line))) return say(unavailable);
      const used = pack.data[0] ?? line?.package_applications.find((a) => a.reversed_at === null);
      const whose = (a: { parent_packages: { student_id: string | null } | null }) => {
        const owner = a.parent_packages?.student_id;
        return `${owner ? `${family.children.find((c) => c.id === owner)?.name ?? "your child"}'s` : "your"} package`;
      };
      if (used) return say(`1 lesson from ${whose(used)}`);
      if (funding === "funded") return say(unavailable);
      const returned = line?.package_applications[0];
      if (returned && !isCharged(status)) return say(`1 lesson given back to ${whose(returned)}`);
      if (line && Number(line.amount) > 0) {
        const month = line.invoices?.billing_month;
        const off = Number(line.referral_discount);
        if (funding && (!month || line.referral_discount == null || !Number.isFinite(Number(line.amount)))) return say(unavailable);
        const billed = `${formatSgd(Number(line.amount) - off)}${off > 0 ? ` after ${formatSgd(off)} referral discount` : ""}${month ? `, on ${monthName(month, today)}'s invoice` : ""}`;
        const notes = line.credit_notes.filter((c) => c.status !== "reversed");
        const back = funding ? notes.reduce((sum, c) => sum + Number(c.amount), 0) : Number(notes[0]?.amount ?? 0);
        if (funding && (notes.some((c) => !c.status || c.amount == null) || !Number.isFinite(back) || !Number.isFinite(off) ||
            back < 0 || off < 0 || Math.round((back + off) * 100) > Math.round(Number(line.amount) * 100))) return say(unavailable);
        return say(back > 0 ? `${billed}. ${formatSgd(back)} given back as credit` : billed);
      }
      if (funding) return say(unavailable);
      if (!isCharged(status) && miss.data[0]?.reason !== "charged_adhoc") return say(MISSED_LESSON.charge);
      return say(lesson.date.slice(0, 7) === today.slice(0, 7) ? `On ${monthName(lesson.date, today)}'s invoice` : "Not on an invoice");
    }
    read().catch(() => say("Could not be loaded"));
    return () => {
      alive = false;
    };
  }, [lesson, family, sessionId, childId, status]);

  return answer?.lesson === lesson && answer.family === family ? answer.cost : "Loading…";
}
