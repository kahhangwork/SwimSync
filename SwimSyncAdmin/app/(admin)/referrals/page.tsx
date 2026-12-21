"use client";


import { PageHeader } from "@/components/PageHeader";
import { usePageCount } from "@/components/usePageCount";
import { useReferrals } from "./domain/useReferrals";
import { SettingsSection } from "./ui/SettingsSection";
import { ReferralsSection } from "./ui/ReferralsSection";
import { RewardsSection } from "./ui/RewardsSection";
import { CodesSection } from "./ui/CodesSection";
import { GrantModal } from "./ui/GrantModal";

export default function ReferralsPage() {
  const r = useReferrals();
  const count = usePageCount(r.referrals.length, { loading: r.loading, failed: r.loadFailed });

  const pending = r.loading || r.busy || r.saving;

  return (
    <div>
      <PageHeader title="Referrals" />

      {r.error && !r.grantModal && (
        <div role="alert" className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {r.error}
        </div>
      )}

      {r.loading && <p className="text-body text-ink-muted">Loading…</p>}
      {r.loadFailed && !r.loading && <button type="button" className="font-semibold text-primary" onClick={r.retry}>Retry</button>}
      <fieldset hidden={r.loadFailed || r.loading} disabled={pending} className="min-w-0">
        <ReferralsSection count={count} referrals={r.referrals} busy={r.busy} onVoid={r.voidReferral} />

        <RewardsSection
          rewards={r.rewards}
          busy={r.busy}
          onVoid={r.voidReward}
          onGrant={() => r.setGrantModal(true)}
        />

        <CodesSection memberships={r.memberships} busy={r.busy} onToggle={r.toggleCode} />

        {r.settings && (
          <SettingsSection
            settings={r.settings}
            setSettings={r.setSettings}
            saving={r.saving}
            onSave={r.saveSettings}
          />
        )}
      </fieldset>

      <GrantModal
        open={r.grantModal}
        error={r.error}
        onClose={() => r.setGrantModal(false)}
        memberships={r.memberships}
        grantParent={r.grantParent}
        setGrantParent={r.setGrantParent}
        grantReason={r.grantReason}
        setGrantReason={r.setGrantReason}
        busy={r.busy}
        onGrant={r.grant}
      />
    </div>
  );
}
