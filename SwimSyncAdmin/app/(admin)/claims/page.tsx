"use client";

import { PageHeader } from "@/components/PageHeader";
import { useClaims } from "./domain/useClaims";
import { PendingClaimCard } from "./ui/PendingClaimCard";
import { DecidedClaims } from "./ui/DecidedClaims";
import { ApproveClaimModal } from "./ui/ApproveClaimModal";

export default function ClaimsPage() {
  const p = useClaims();

  if (p.loading) return <p className="text-body text-ink-muted">Loading…</p>;

  return (
    <div>
      <PageHeader
        title="Parent Requests"
        subtitle="Parents asking to be linked to a child already on your roster"
      />

      {p.error && (
        <div className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-3">
          <p className="text-body text-status-warning-text">{p.error}</p>
        </div>
      )}

      {p.pending.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-8 text-center">
          <p className="text-body text-ink-muted">Nothing waiting.</p>
          <p className="mt-1 text-label text-ink-muted">
            When a parent adds a child who looks like one already on your
            roster, their request appears here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {p.pending.map((c) => (
            <PendingClaimCard
              key={c.id}
              c={c}
              contested={p.contested.has(c.student_id)}
              busy={p.busy}
              pkgByParent={p.pkgByParent}
              onApprove={p.setConfirming}
              onDecline={p.decline}
            />
          ))}
        </div>
      )}

      <DecidedClaims
        decided={p.decided}
        showDecided={p.showDecided}
        setShowDecided={p.setShowDecided}
        busy={p.busy}
        onUndo={p.undo}
      />

      <ApproveClaimModal
        confirming={p.confirming}
        onClose={() => p.setConfirming(null)}
        nameChoice={p.nameChoice}
        setNameChoice={p.setNameChoice}
        busy={p.busy}
        onApprove={p.approve}
      />
    </div>
  );
}
