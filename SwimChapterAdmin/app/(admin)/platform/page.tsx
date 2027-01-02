"use client";

import { useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useNotice } from "./domain/useNotice";
import { usePlatformAccess } from "./domain/usePlatformAccess";
import { useOwnerTransfer } from "./domain/useOwnerTransfer";
import { useProvisioning } from "./domain/useProvisioning";
import { useFamilyStatus } from "./domain/useFamilyStatus";
import { useStudentMove } from "./domain/useStudentMove";
import { useStaffLogins } from "./domain/useStaffLogins";
import { useSuspend } from "./domain/useSuspend";
import { useTwoStepReset } from "./domain/useTwoStepReset";
import { useTenants } from "./domain/useTenants";
import { FamilyStatusSection } from "./ui/FamilyStatusSection";
import { MoveStudentModal } from "./ui/MoveStudentModal";
import { NewBusinessForm } from "./ui/NewBusinessForm";
import { NotPlatformAdmin } from "./ui/NotPlatformAdmin";
import { OwnerModal } from "./ui/OwnerModal";
import { StudentMoveSection } from "./ui/StudentMoveSection";
import { StaffLoginsModal } from "./ui/StaffLoginsModal";
import { SuspendModal } from "./ui/SuspendModal";
import { ProvisionedBanner } from "./ui/ProvisionedBanner";
import { StrandedPanel } from "./ui/StrandedPanel";
import { TwoStepResetModal } from "./ui/TwoStepResetModal";
import { TenantsTable } from "./ui/TenantsTable";


export default function PlatformPage() {
  const { allowed, check } = usePlatformAccess();
  const { message, setMessage } = useNotice();
  const { tenants, stranded, loadError, strandedError, load: loadTenants } = useTenants();
  const {
    showNew,
    setShowNew,
    creating,
    resending,
    newBiz,
    setNewBiz,
    newBizError,
    setNewBizError,
    provisioned,
    setProvisioned,
    provisionTenant,
    resendInvite,
  } = useProvisioning(loadTenants, setMessage);
  const {
    ownerModal,
    ownerAdmins,
    ownerLoading,
    ownerChoice,
    setOwnerChoice,
    ownerSaving,
    ownerError,
    openOwnerModal,
    closeOwnerModal,
    reassignOwner,
  } = useOwnerTransfer(setMessage, loadTenants);
  const logins = useStaffLogins(setMessage);
  const twoStepReset = useTwoStepReset(setMessage);
  const {
    suspendModal,
    setSuspendModal,
    suspendBusy,
    suspendError,
    toggleSuspend,
  } = useSuspend(setMessage, loadTenants, logins.finish);
  const {
    search,
    setSearch,
    students,
    covMap,
    coverageError,
    moving,
    moveNonce,
    pendingMove,
    handleSearch,
    handleMove,
    doMove,
    cancelMove,
  } = useStudentMove(tenants, setMessage);
  const { famSearch, setFamSearch, families, famMessage, handleFamilySearch } =
    useFamilyStatus();

  useEffect(() => {
    void (async () => {
      if (await check()) await loadTenants();
    })();
  }, []);


  if (allowed === null) return <div className="p-6 text-ink-muted">Loading…</div>;

  if (!allowed) return <NotPlatformAdmin />;

  return (
    <div>
      <PageHeader title="Platform" />

      {loadError && (
        <div className="mb-6 rounded-card border border-status-danger-border bg-status-danger-bg p-3 text-body text-status-danger-text">
          Could not load the overview: {loadError} <button type="button" onClick={() => loadTenants()}>Retry</button>
        </div>
      )}

      {provisioned && (
        <ProvisionedBanner
          provisioned={provisioned}
          onDismiss={() => setProvisioned(null)}
        />
      )}

      <div data-platform-card className="mb-8 rounded-card border border-border bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-body font-semibold text-ink">Businesses</h2>
          <button
            onClick={() => {
              setShowNew(true);
              setNewBizError(null);
            }}
            className="shrink-0 rounded-control bg-primary px-3 py-2 text-body font-semibold text-white hover:bg-primary-hover"
          >
            New business
          </button>
        </div>

        {showNew && (
          <NewBusinessForm
            newBiz={newBiz}
            setNewBiz={setNewBiz}
            newBizError={newBizError}
            creating={creating}
            onSubmit={provisionTenant}
            onCancel={() => setShowNew(false)}
          />
        )}
        <TenantsTable
          tenants={tenants}
          loadError={loadError}
          resending={resending}
          onResend={resendInvite}
          onChangeOwner={openOwnerModal}
          onSuspend={setSuspendModal}
          onCheckLogins={logins.open}
          onResetTwoStep={twoStepReset.open}
        />

        <OwnerModal
          ownerModal={ownerModal}
          ownerAdmins={ownerAdmins}
          ownerLoading={ownerLoading}
          ownerChoice={ownerChoice}
          ownerSaving={ownerSaving}
          ownerError={ownerError}
          onChoose={setOwnerChoice}
          onConfirm={reassignOwner}
          onClose={closeOwnerModal}
        />

        <SuspendModal
          suspendModal={suspendModal}
          suspendBusy={suspendBusy}
          suspendError={suspendError}
          onConfirm={toggleSuspend}
          onClose={() => setSuspendModal(null)}
        />

        <TwoStepResetModal reset={twoStepReset} />

        <StaffLoginsModal
          target={logins.target}
          rows={logins.rows}
          total={logins.total}
          busy={logins.busy}
          fixing={logins.fixing}
          error={logins.error}
          unfinished={logins.unfinished}
          onFix={logins.fix}
          onCheck={() => logins.target && logins.open(logins.target)}
          onClose={logins.close}
        />
      </div>

      {strandedError && <div role="alert">Could not load parents without a business. <button type="button" onClick={() => loadTenants()}>Retry</button></div>}
      {stranded.length > 0 && <StrandedPanel stranded={stranded} />}

      {coverageError && <p role="alert">Could not load package details. Search again to retry.</p>}
      <StudentMoveSection
        tenants={tenants}
        students={students}
        covMap={covMap}
        moving={moving}
        confirming={pendingMove !== null}
        moveNonce={moveNonce}
        search={search}
        setSearch={setSearch}
        message={message}
        onSearch={handleSearch}
        onMove={handleMove}
      />

      <MoveStudentModal
        pendingMove={pendingMove}
        onConfirm={doMove}
        onCancel={cancelMove}
      />

      <FamilyStatusSection
        famSearch={famSearch}
        setFamSearch={setFamSearch}
        families={families}
        famMessage={famMessage}
        onSearch={handleFamilySearch}
      />
    </div>
  );
}
