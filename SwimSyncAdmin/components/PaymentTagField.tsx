"use client";

import { useEffect, useRef, useState } from "react";
import { Tag } from "@/components/ui/Tag";
import { PAYMENT_TAG_LABEL, PAYMENT_TAGS, isPaymentTag, type PaymentTag } from "@/lib/paymentTag";
import { savePaymentTag } from "@/lib/paymentTag.rpc";

type Props = {
  student: { id: string; full_name: string };
  tag: PaymentTag;
  canEdit: boolean;
  onSaved: (tag: PaymentTag) => void;
};

export function PaymentTagField({ student, tag, canEdit, onSaved }: Props) {
  const [chosen, setChosen] = useState(tag);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    setChosen(tag);
    setError(null);
  }, [tag, student.id]);

  if (!canEdit) return <Tag tone="neutral">{PAYMENT_TAG_LABEL[tag]}</Tag>;

  async function choose(value: string) {
    if (busy.current || !isPaymentTag(value) || value === chosen) return;
    busy.current = true;
    setChosen(value);
    setSaving(true);
    setError(null);
    const problem = await savePaymentTag(student.id, value);
    busy.current = false;
    setSaving(false);
    if (problem) {
      setChosen(chosen);
      setError(problem);
    } else {
      onSaved(value);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <select
        aria-label={`Payment tag for ${student.full_name}`}
        value={chosen}
        disabled={saving}
        onChange={(e) => choose(e.target.value)}
        className="h-[1.875rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-status-neutral-bg disabled:text-ink-muted"
      >
        {PAYMENT_TAGS.map((option) => (
          <option key={option} value={option}>{PAYMENT_TAG_LABEL[option]}</option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-label text-status-danger-text">{error}</span>
      )}
    </span>
  );
}
