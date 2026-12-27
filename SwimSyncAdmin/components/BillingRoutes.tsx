"use client";

import { useEffect, useRef, useState } from "react";
import { Context, cancelled, type Review } from "./LessonReview";
import { usePathname } from "next/navigation";
import { packageChildren, readReview, reviewTitles, type ReviewAction, type ReviewArgs, type ReviewResult } from "@/lib/lessonReview";
import { supabase } from "@/lib/supabase";
import { usePermissions } from "./PermissionsProvider";
import { Modal } from "./Modal";
import { Button } from "./ui/Button";

type Pending = {
  action: ReviewAction;
  args: ReviewArgs;
  preview: ReturnType<typeof readReview>;
  resolve: (result: ReviewResult) => void;
};
function refusal(code?: string, detail = ""): ReviewResult {
  const known: [RegExp, string][] = [
    [/^This family joined with a referral code/, "Check the pending referral on Referrals. A carried-over package requires the referral to be voided first."],
    [/^A lesson has already drawn/, "This package has already paid for a lesson. Review a refund instead of changing the child."],
    [/^That package expired on/, "This package expired. Check the original start date and package validity."],
    [/^This package has already been brought in/, "This package has already been brought in."],
    [/^That package is no longer offered/, "This package is no longer offered. Choose a current product."],
    [/^Original payment records/, "The original payments do not match this family. Check the payment history with Billing."],
    [/^No lessons to void/, "No lessons remain to void on this date."],
    [/^Nothing changed/, "Nothing changed. Reload the record."],
  ];
  const advice = known.find(([prefix]) => prefix.test(detail))?.[1];
  const messages = new Map([
    ["42501", "Ask an administrator with the required Billing, Packages or Operations permissions to review this change."],
    ["TR001", "This invoiced lesson cannot switch between Present and a paid trial. Ask Billing to credit the original charge before collecting the correct amount separately."],
    ["TR003", "The booking changed. Reload the lesson and check its guest list."],
    ["40001", "Lesson charges are being updated. Please try again."],
    ["PK001", detail.startsWith("Ask an admin to review ") && detail.includes(" in Holidays for ")
      ? "An earlier class is closed for a holiday. Check its missing marks in Holidays before trying again."
      : "Check earlier unmarked lessons for this family before spending a package credit."],
    ["PK003", "The package end date changed. Check the new date before extending it."],
    ["PV002", "The amounts or lessons changed. Reload and review again."],
    ["PV005", "A lesson price is missing. Check open class prices or ask Billing to review closed lessons individually."],
    ["HD005", "The available classes changed. Choose classes again."],
    ["HD004", "The whole day cannot be restored. Review the affected lessons individually."],
    ["CN001", "A credit has already been used. Ask Billing to review the credit before correcting this lesson."],
    ["CN002", "Ask Billing to resolve the outstanding correction first."],
    ["57014", "The review took too long. Check the charge history before trying again."],
    ["AB002", detail.startsWith("Only open lessons")
      ? "Only open, uninvoiced lessons allow reversal. After billing, use the financial correction process."
      : "Check the current mark, family and settlement history before trying again."],
    ["TR004", "This child already attended a regular lesson or paid trial. Cancel the booking or record regular attendance."],
  ]);
  return { ...cancelled, code: code ?? null, error: messages.get(code ?? "") ?? advice ?? "Could not verify this change. Reload and check the record before trying again." };
}

export function BillingRoutes({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { tenantId } = usePermissions();
  if (!tenantId || !/^\/(lessons|packages|holidays|invoices)(\/|$)/.test(path)) return children;
  return <LessonReviewProvider key={tenantId + path}>{children}</LessonReviewProvider>;
}

export function LessonReviewProvider({ children }: { children: React.ReactNode }) {
  const { tenantId } = usePermissions();
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<boolean | null>();
  const [pending, setPending] = useState<Pending | null>(null);
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);
  const uncertain = useRef<ReviewResult | null>(null);
  const confirming = useRef(false);
  const current = useRef<Pending | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase.rpc("lesson_billing_enabled", {});
        if (active) setMode(!error && typeof data === "boolean" ? data : null);
      } catch {
        if (active) setMode(null);
      }
    }
    void load();
    return () => {
      active = false;
      generation.current++;
      current.current?.resolve(cancelled);
      current.current = null;
    };
  }, [tenantId, attempt]);

  const review: Review = async (action, input) => {
    if (uncertain.current) return uncertain.current;
    if (!mode || busy.current || !tenantId) return refusal();
    busy.current = true;
    const request = generation.current;
    const args = { ...input };
    try {
      const { data, error } = await supabase.rpc("review_lesson_change", { p_school: tenantId, p_action: action, p_args: args });
      if (request !== generation.current) return cancelled;
      if (error) return refusal(error.code, error.message);
      const ids = packageChildren(data);
      const names = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 80) {
        const batch = ids.slice(i, i + 80);
        const people = await supabase.from("students").select("id, full_name").eq("tenant_id", tenantId).in("id", batch);
        if (request !== generation.current) return cancelled;
        if (people.error || !people.data) return refusal();
        for (const student of people.data) names.set(student.id, student.full_name);
      }
      if (typeof args.student === "string" && ids.includes(args.student) && !names.has(args.student)) return refusal();
      const preview = readReview(data, names, Array.isArray(args.classes) ? args.classes : undefined, action);
      if (!preview.rows.length && action !== "reconcile") return refusal();
      return await new Promise<ReviewResult>((resolve) => {
        current.current = { action, args, preview, resolve };
        setVerified(false);
        setPending(current.current);
      });
    } catch {
      return refusal();
    } finally {
      busy.current = false;
    }
  };

  const mustVerify = pending?.action === "void" && pending.preview.recorded.length > 0;
  function finish(result: ReviewResult) {
    current.current?.resolve(result);
    current.current = null;
    setPending(null);
    confirming.current = false;
    setSaving(false);
  }

  function lostConfirmation() {
    uncertain.current = { ...cancelled, error: "This change may have been saved. Reload the page and check the records before trying again." };
    finish(uncertain.current);
  }

  async function confirm() {
    if (!tenantId || !pending || confirming.current || (mustVerify && !verified)) return;
    const { preview, action, args } = pending;
    confirming.current = true;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("review_lesson_change", {
        p_school: tenantId, p_action: action, p_args: args, p_seen: preview.proof,
      });
      if (error) {
        if (!error.code || error.code.startsWith("PGRST")) return lostConfirmation();
        return finish(refusal(error.code, error.message));
      }
      if (!data || typeof data !== "object" || Array.isArray(data) || data.confirmed !== true || data.proof !== preview.proof) {
        return lostConfirmation();
      }
      const packageId = typeof data.package_id === "string" ? data.package_id : null;
      if ((action === "sale" || action === "carry") && !packageId) return lostConfirmation();
      if (args.package !== undefined && packageId !== args.package) return lostConfirmation();
      finish({ ...cancelled, confirmed: true, packageId });
    } catch {
      lostConfirmation();
    }
  }

  if (tenantId && mode === null) return (
    <div role="alert" className="flex items-center gap-3">
      Unable to check the billing rules.
      <Button variant="secondary" onClick={() => { setMode(undefined); setAttempt(n => n + 1); }}>Retry</Button>
    </div>
  );
  if (tenantId && mode === undefined) return <p role="status">Checking billing rules…</p>;
  const cancel = () => { if (!confirming.current) finish(cancelled); };
  return (
    <Context.Provider value={{ enabled: mode === true, review }}>
      {children}
      {pending && (
        <Modal title={reviewTitles[pending.action]} open onClose={cancel} dismissDisabled={saving} size="lg">
          {pending.args.date && <p className="mb-3 text-body">{pending.args.date}</p>}
          {(pending.action === "void" || pending.action === "restore") && (
            <div className="mb-3 text-body font-medium">
              {pending.preview.classes.length ? <>
                Selected classes
                <ul>{pending.preview.classes.map((row, index) => <li key={index}>{row}</li>)}</ul>
              </> : pending.action === "void" ? "Whole day, including extra lessons" : "All holiday marks on this date"}
            </div>
          )}
          {mustVerify && (
            <label className="mb-4 flex items-start gap-2 text-body">
              <input type="checkbox" checked={verified} disabled={saving} onChange={event => setVerified(event.target.checked)} />
              I checked with {pending.preview.recorded.join(", ")} and confirmed these lessons did not take place.
            </label>
          )}
          {!pending.preview.rows.length && <p>All open lessons are already allocated.</p>}
          {pending.preview.rows.map((row, index) => (
            <section key={index} className="break-words border-t border-border py-3 text-body">
              <h3 className="font-semibold">{row.label}</h3>
              <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                <dt>Before</dt><dd className="text-right tabular-nums">{row.before}</dd>
                <dt>After</dt><dd className="text-right tabular-nums">{row.after}</dd>
              </dl>
            </section>
          ))}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {mustVerify && !verified && <span className="text-body">Check with the listed staff first.</span>}
            <Button variant="secondary" disabled={saving} onClick={cancel}>Cancel</Button>
            <Button variant={pending.action === "void" ? "destructive" : "primary"}
              disabled={saving || (mustVerify && !verified)} onClick={confirm}>
              {saving ? "Saving…" : "Confirm changes"}
            </Button>
          </div>
        </Modal>
      )}
    </Context.Provider>
  );
}
