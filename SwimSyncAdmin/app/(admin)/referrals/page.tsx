"use client";


import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { useReferrals } from "./domain/useReferrals";
import { SettingsSection } from "./ui/SettingsSection";
import { ReferralsSection } from "./ui/ReferralsSection";
import { RewardsSection } from "./ui/RewardsSection";
import { CodesSection } from "./ui/CodesSection";
import { GrantModal } from "./ui/GrantModal";

export default function ReferralsPage() {
  const r = useReferrals();

  if (r.loading) return <div className="text-body text-ink-muted">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Referrals"
        subtitle="A double-sided package discount: a friend saves on their first package, and the family who referred them saves on their next."
        action={<Button variant="outline" onClick={() => r.setGrantModal(true)}>Grant a reward</Button>}
      />

      {r.error && (
        <div role="alert" className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {r.error}
        </div>
      )}

      <ReferralsSection referrals={r.referrals} busy={r.busy} onVoid={r.voidReferral} />

      <RewardsSection rewards={r.rewards} busy={r.busy} onVoid={r.voidReward} />

      <CodesSection memberships={r.memberships} busy={r.busy} onToggle={r.toggleCode} />

      {r.settings && (
        <SettingsSection
          settings={r.settings}
          setSettings={r.setSettings}
          saving={r.saving}
          onSave={r.saveSettings}
        />
      )}

      <GrantModal
        open={r.grantModal}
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
