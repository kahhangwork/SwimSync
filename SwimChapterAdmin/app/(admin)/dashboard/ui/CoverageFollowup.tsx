import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { formatSgDate } from "@/lib/lessonDates";
import type { CoverageFamily, Gap } from "../types";
import { ActionLink } from "./ActionLink";

function choiceKey(family: CoverageFamily, gap: Gap) {
  return [family.id, gap.student_id, gap.category_id, gap.class_id, gap.held].join("/");
}

export function CoverageFollowup({ families, save, checking = false }: {
  families: CoverageFamily[];
  checking?: boolean;
  save: (gap: Gap) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    if (selected && !families.some(family => family.gaps.some(gap => choiceKey(family, gap) === selected))) {
      setSelected(null);
    }
  }, [families, selected]);

  function close() {
    if (saving.current) return;
    setOpen(false);
    setSelected(null);
  }

  async function confirm(family: CoverageFamily, gap: Gap) {
    if (saving.current || checking || failed || selected !== choiceKey(family, gap)) return;
    saving.current = true;
    setBusy(true);
    try {
      await save(gap);
      setSelected(null);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="row" onClick={() => setOpen(true)}>Follow up</Button>
      <Modal open={open} onClose={close} dismissDisabled={busy} title="Families without package coverage" size="lg">
        <p className="text-body text-ink-secondary">
          Ask about renewing, paying per lesson or leaving the class. With no reply, the place stays reserved
          and normal charges continue. An offer alone does not cover lessons.
        </p>
        <div className="my-3"><ActionLink href="/packages">Open packages</ActionLink></div>
        {checking && <p role="status" className="text-body text-ink-muted">Checking the latest coverage…</p>}
        {families.map(family => (
          <section key={family.id} className="border-t border-divider py-3 text-body">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="mr-auto font-semibold">{family.name}</h3>
              {family.phone && <a className="text-primary underline" href={"tel:" + family.phone}>Call</a>}
              {family.email && <a className="text-primary underline" href={"mailto:" + family.email}>Email</a>}
              {!family.email && !family.phone && <span className="text-ink-secondary">Contact details unavailable</span>}
            </div>
            {family.gaps.map(gap => (
              <div key={gap.student_id + "/" + gap.class_id} className="mt-3 rounded-control bg-ground p-3">
                <p className="font-semibold">{gap.child} · {gap.category}</p>
                <p className="mb-2 text-ink-secondary">{gap.title} · Next lesson {formatSgDate(gap.next_day, { day: "numeric", month: "short", year: "numeric" })}</p>
                {selected === choiceKey(family, gap) ? (
                  <>
                    <p>Has the family agreed to pay per lesson for {gap.child} in this class type?
                      Confirming removes this reminder. It does not change the bill.</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="row" variant="secondary" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
                      <Button size="row" disabled={busy || failed || checking} onClick={() => confirm(family, gap)}>
                        {busy ? "Saving…" : "Confirm choice"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button size="row" variant="secondary" disabled={busy || failed || checking}
                    aria-label={`Pay per lesson for ${gap.child} · ${gap.category} · ${gap.title}`} onClick={() => setSelected(choiceKey(family, gap))}>
                    Pay per lesson
                  </Button>
                )}
              </div>
            ))}
          </section>
        ))}
        {failed && <p role="alert" className="text-body text-status-danger-text">Could not verify this choice. Reload Home to check before trying again.</p>}
      </Modal>
    </>
  );
}
