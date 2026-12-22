"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useClaims } from "./domain/useClaims";
import { PendingClaimCard } from "./ui/PendingClaimCard";
import { DecidedClaims } from "./ui/DecidedClaims";
import { ApproveClaimModal } from "./ui/ApproveClaimModal";

export default function ClaimsPage() {
  const p = useClaims();

  if (p.loading) return <p className="text-body text-ink-muted">Loading…</p>;

  return (
    <div>
      <PageHeader title="Parent requests" />

      {p.error && (
        <div className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg px-4 py-3">
          <p className="text-body text-status-warning-text">{p.error}</p>
        </div>
      )}

      {p.pending.length === 0 ? !p.loadFailed && (
        <EmptyState
          title="Nothing waiting."
          hint="When a parent adds a child who looks like one already on your roster, their request appears here."
          action={<Link href="/parents" className="font-medium text-primary hover:underline">Find your join code in Families</Link>}
        />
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
