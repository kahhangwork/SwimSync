
import { Button } from "@/components/Button";
import { Person } from "@/components/ui/Person";
import { claimDayLabel } from "../domain/claimsRows";
import type { Claim } from "../types";

type Props = {
  decided: Claim[];
  showDecided: boolean;
  setShowDecided: (fn: (s: boolean) => boolean) => void;
  busy: string | null;
  onUndo: (c: Claim) => void;
};

export function DecidedClaims(p: Props) {
  if (p.decided.length === 0) return null;
  return (
    <div className="mt-8">
      <button
        onClick={() => p.setShowDecided((s) => !s)}
        className="text-body font-medium text-primary hover:text-primary-hover"
      >
        {p.showDecided ? "Hide" : "Show"} decided requests ({p.decided.length})
      </button>

      {p.showDecided && (
        <div className="mt-3 space-y-2">
          {p.decided.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-control border border-border bg-surface px-4 py-3"
            >
              <div>
                <p className="text-body text-ink">
                  <span className="font-medium"><Person name={c.student_name} /></span>{" "}
                  {c.status === "approved" ? "linked to" : "not linked to"}{" "}
                  <span className="font-medium"><Person name={c.parent_name} /></span>
                </p>
                <p className="text-label text-ink-muted">
                  {c.status}
                  {c.decided_at
                    ? ` · ${claimDayLabel(c.decided_at)}`
                    : ""}
                </p>
              </div>

              {c.status === "approved" && (
                <Button
                  variant="outline"
                  onClick={() => p.onUndo(c)}
                  disabled={p.busy === c.id}
                >
                  Undo this link
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
