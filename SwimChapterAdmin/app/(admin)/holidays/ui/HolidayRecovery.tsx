import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { STATUS_LABELS } from "@/lib/attendanceLabels";
import { longDay } from "@/lib/longDay";
import type { ReviewResult } from "@/lib/lessonReview";
import type { CorrectionStatus, RecoveryCase } from "../types";

type Props = {
  date: string;
  cases: RecoveryCase[];
  busy: boolean;
  message: string | null;
  error: string | null;
  onClose: () => void;
  onCorrect: (row: RecoveryCase, status: CorrectionStatus, reason: string) => Promise<ReviewResult | undefined>;
};

const keyOf = (row: RecoveryCase) => row.lesson_session_id + ":" + row.student_id;
const recoveryMarks = ["present", "absent", "cancelled_rain", "cancelled_coach"] as const;
const field = "mt-1 h-9 w-full rounded-control border border-border-strong bg-surface px-3 text-body text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function duplicates(values: string[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return repeated;
}

function lessonChoices(cases: RecoveryCase[]) {
  const namesakes = duplicates(cases.map(row => row.child));
  const labels = cases.map(row => {
    const id = row.child === "Former student" || namesakes.has(row.child) ? " " + row.student_id.slice(-8) : "";
    return row.child + id + " · " + row.title;
  });
  const sameTitle = duplicates(labels);
  const choices = labels.map((label, i) => sameTitle.has(label)
    ? label + " · Lesson " + cases[i].lesson_session_id.slice(-8) : label);
  const collisions = duplicates(choices);
  return choices.map((label, i) => ({
    key: keyOf(cases[i]),
    label: collisions.has(label) ? label + " · " + keyOf(cases[i]) : label,
  }));
}

function correctionGuidance(result?: ReviewResult) {
  switch (result?.code) {
    case "42501":
      return "This correction was refused. Ask an administrator with Operations, Billing and Packages edit access to review it.";
    case "CN001":
      return <>An invoice already used this credit. The correction was not saved. Check the child and linked invoice in{" "}
        <Link href="/credit-notes" target="_blank" rel="noopener noreferrer" className="underline">Credit notes</Link>.
        If you can verify the note for this lesson, choose More actions, then Void. Return here to review the correction again.</>;
    case "CN002":
      return <>The charge from a voided credit note was already billed or written off. The correction was not saved.
        Ask Billing to check the adjustment in{" "}
        <Link href="/invoices" target="_blank" rel="noopener noreferrer" className="underline">Monthly invoices</Link> and resolve it separately.</>;
    default:
      return result?.error;
  }
}

export function HolidayRecovery({ date, cases, busy, message, error, onClose, onCorrect }: Props) {
  const choices = useMemo(() => lessonChoices(cases), [cases]);
  const [refusal, setRefusal] = useState<ReviewResult>();
  const warning = correctionGuidance(refusal) ?? error;
  const [selection, setSelection] = useState("");
  const [mark, setMark] = useState<typeof recoveryMarks[number] | "">("");
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const selected = cases.find(row => keyOf(row) === selection) ?? cases[0];
  const ready = mark && reason.trim();

  return (
    <Modal title={`Correct attendance · ${longDay(date)}`} open={!busy} onClose={onClose}>
      <div className="space-y-4 text-body text-ink-secondary">
        {message && <p role="status" className="text-status-success-text">{message}</p>}
        {warning && <p role="alert" className="text-status-danger-text">{warning}</p>}
        <label className="block font-medium">
          Lesson
          <select className={field} value={keyOf(selected)} onChange={event => {
            setSelection(event.target.value);
            setMark("");
            setReason("");
            setInvalid(false);
            setRefusal(undefined);
          }}>
            {choices.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <p>{selected.previous_status ? `Previous mark · ${STATUS_LABELS[selected.previous_status]}` : "No saved mark"}</p>
        <label className="block font-medium">
          Attendance
          <select className={field} value={mark} onChange={event => setMark(recoveryMarks.find(key => key === event.target.value) ?? "")}>
            <option value="">Choose a mark</option>
            {recoveryMarks.map(key => <option key={key} value={key}>{STATUS_LABELS[key]}</option>)}
          </select>
        </label>
        <p><Link href={`/lessons/${selected.class_id}/${date}`} className="text-primary underline">Correct a trial on the lesson roster</Link>.</p>
        <label className="block font-medium">
          Reason
          <input className={field} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        {invalid && !ready && <p role="alert" className="text-status-danger-text">Choose a mark and enter a reason.</p>}
        {!refusal?.error && <p>Check Recorded after billing in <Link href="/invoices" className="text-primary underline">Monthly invoices</Link> for any charge that still needs payment.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={async () => {
            if (!mark || !reason.trim()) return setInvalid(true);
            const result = await onCorrect(selected, mark, reason);
            if (result) setRefusal(result);
          }}>Review correction</Button>
        </div>
      </div>
    </Modal>
  );
}
