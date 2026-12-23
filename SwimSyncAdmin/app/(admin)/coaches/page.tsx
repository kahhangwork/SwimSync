"use client";

import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { useCoaches } from "./domain/useCoaches";
import { useCoachRates } from "./domain/useCoachRates";
import { NewCoachButton } from "./ui/NewCoachButton";
import { CoachesTable } from "./ui/CoachesTable";
import { CreateCoachModal } from "./ui/CreateCoachModal";
import { DisableCoachModal } from "./ui/DisableCoachModal";
import { ReactivateCoachModal } from "./ui/ReactivateCoachModal";
import { RateModal } from "./ui/RateModal";

export default function CoachesPage() {
  const p = useCoaches();
  const { page, pending, error, query } = p.list;
  const pay = useCoachRates(page);
  const count = usePageCount(page?.scopeTotal ?? 0, { loading: pending || !page, failed: !!error });

  return (
    <div>
      <PageHeader title="Coaches" />

      {p.createWarning && (
        <p role="alert" className="mb-4 rounded-card bg-status-warning-bg p-3 text-body text-status-warning-text">
          {p.createWarning}
        </p>
      )}

      <CoachesTable
        model={p}
        pay={pay}
        count={<ListCount noun="coaches" total={count} shown={pending ? undefined : page?.total}
          narrowed={!!query.search.trim() || Object.keys(query.filters).length > 0} />}
        end={<NewCoachButton onOpen={p.openCreate} />}
      />

      <RateModal model={pay} />

      <CreateCoachModal
        open={p.showCreate}
        onClose={() => p.setShowCreate(false)}
        name={p.name}
        setName={p.setName}
        email={p.email}
        setEmail={p.setEmail}
        phone={p.phone}
        setPhone={p.setPhone}
        password={p.password}
        setPassword={p.setPassword}
        creating={p.creating}
        createError={p.createError}
        handleCreate={p.handleCreate}
      />

      <DisableCoachModal
        disableModal={p.disableModal}
        onClose={() => p.setDisableModal(null)}
        replacementId={p.replacementId}
        setReplacementId={p.setReplacementId}
        replacementOptions={p.replacementOptions}
        replacementError={p.replacementError}
        replacementLoading={p.replacementLoading}
        impact={p.impact}
        impactError={p.impactError}
        actionError={p.actionError}
        actionBusy={p.actionBusy}
        handleDisable={p.handleDisable}
        onRetry={p.retryDisableChecks}
      />

      <ReactivateCoachModal
        reactivateModal={p.reactivateModal}
        onClose={() => p.setReactivateModal(null)}
        actionError={p.actionError}
        actionBusy={p.actionBusy}
        handleReactivate={p.handleReactivate}
      />
    </div>
  );
}
