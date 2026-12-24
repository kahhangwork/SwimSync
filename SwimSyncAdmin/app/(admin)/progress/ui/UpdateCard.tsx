import { useId } from "react";
import { Button } from "@/components/Button";
import { Person } from "@/components/ui/Person";
import { coachTitle, wordsProblem, writtenLabel } from "../domain/progressRows";
import type { Decision } from "../domain/useReview";
import type { ReviewCard } from "../types";

type Props = {
  card: ReviewCard;
  canEdit: boolean;
  busy: string | null;
  problem: string | null;
  onType: (card: ReviewCard, words: string) => void;
  onForget: (id: string) => void;
  onDecide: (card: ReviewCard, decision: Decision) => Promise<void>;
};

const WORDS = "whitespace-pre-wrap break-words text-body text-ink";

export function UpdateCard(p: Props) {
  const { card } = p;
  const { row } = card;
  const id = useId();
  const refusal = wordsProblem(card.words);
  const saving = p.busy === card.id;
  const compare = card.state === "changed" || card.state === "moved";
  const label = card.state === "open" ? "What the parent will read" : "What you typed";

  return (
    <article data-testid={`update-${card.id}`} aria-label={row.student_name} className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="font-semibold text-ink"><Person name={row.student_name} /></p>
        <p className="text-body-secondary text-ink-secondary">{coachTitle(row.coach_name)}, {writtenLabel(row.written_at)}</p>
      </div>

      {p.problem && card.state !== "gone" && <p role="alert" className="mt-3 text-body text-status-danger-text">{p.problem}</p>}
      {card.state === "changed" && (
        <p className="mt-3 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
          The coach changed this update after you started typing. Your words are kept below.
        </p>
      )}
      {card.state === "moved" && (
        <p className="mt-3 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
          This update now belongs to {row.student_name}&apos;s record. Your words are kept below.
        </p>
      )}
      {card.state === "gone" && (
        <p className="mt-3 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
          This update is no longer waiting. It was already checked, or the coach deleted it. {row.student_name}&apos;s Swimming tab in Students shows what was shared. Your words are kept below.
        </p>
      )}

      {!p.canEdit ? (
        <p className={`mt-3 ${WORDS}`}>{row.words}</p>
      ) : (
        <>
          <div className={compare ? "mt-3 grid gap-4 md:grid-cols-2" : "mt-3"}>
            <div>
              <label htmlFor={id} className="block text-label font-medium text-ink-muted">{label}</label>
              <textarea
                id={id}
                rows={4}
                value={card.words}
                readOnly={saving || card.state === "gone"}
                onChange={(e) => p.onType(card, e.target.value)}
                className="mt-1 block w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body text-ink read-only:bg-ground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            {compare && (
              <div data-testid="new-words">
                <p className="text-label font-medium text-ink-muted">{card.state === "moved" ? "The coach's words" : "The coach's new words"}</p>
                <p className={`mt-1 rounded-control border border-border bg-ground px-3 py-2 ${WORDS}`}>{row.words}</p>
                <Button variant="outline" size="sm" className="mt-2" disabled={saving} onClick={() => p.onForget(card.id)}>
                  {card.state === "moved" ? "Use the coach's words" : "Use the coach's new words"}
                </Button>
              </div>
            )}
          </div>

          {card.state === "gone" ? (
            <Button variant="outline" className="mt-3" onClick={() => p.onForget(card.id)}>Clear</Button>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button disabled={p.busy !== null || refusal !== null} onClick={() => p.onDecide(card, "share")}>
                {saving ? "Saving…" : "Share with parent"}
              </Button>
              <Button variant="outline" disabled={p.busy !== null} onClick={() => p.onDecide(card, "dont_share")}>
                Don&apos;t share
              </Button>
              {refusal && <p className="text-body-secondary text-status-danger-text">{refusal}</p>}
            </div>
          )}
        </>
      )}
    </article>
  );
}
