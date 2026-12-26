"use client";


import { usePermissions } from "@/components/PermissionsProvider";
import { useLessonReview } from "@/components/LessonReview";
import { NotReceivedModal, NotReceivedSaved } from "@/components/NotReceived";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { WhatsAppQueue } from "@/components/WhatsAppQueue";
import { usePackageList } from "./domain/usePackageList";
import { usePurchaseActions } from "./domain/usePurchaseActions";
import { useExtend } from "./domain/useExtend";
import { useSale } from "./domain/useSale";
import { useBacklogDraw } from "./domain/useBacklogDraw";
import { useGenerateOffers } from "./domain/useGenerateOffers";
import { useRefund } from "./domain/useRefund";
import { useChangeChild } from "./domain/useChangeChild";
import { useEndDate } from "./domain/useEndDate";
import { ListNotices } from "./ui/ListNotices";
import { ExtendModal } from "./ui/ExtendModal";
import { SaleModal } from "./ui/SaleModal";
import { GenerateOffersModal } from "./ui/GenerateOffersModal";
import { ConfirmPaymentModal } from "./ui/ConfirmPaymentModal";
import { CancelModal } from "./ui/CancelModal";
import { BacklogDrawModal } from "./ui/BacklogDrawModal";
import { PendingPanel } from "./ui/PendingPanel";
import { HeldTable } from "./ui/HeldTable";
import { RefundModal, ReverseRefundModal } from "./ui/RefundModal";
import { ChangeChildModal } from "./ui/ChangeChildModal";
import { EndDateModal } from "./ui/EndDateModal";

export default function PackagesPage() {
  const { status, tenantId, perms } = usePermissions();
  const { enabled } = useLessonReview();
  if (status !== "ready" || !tenantId || !["view", "edit"].includes(perms.levels.packages)) return null;
  return <Packages key={[tenantId, perms.levels.packages, perms.levels.billing, enabled].join("/")} reviewEnabled={enabled} />;
}

function Packages({ reviewEnabled }: { reviewEnabled: boolean }) {
  const {
    products,
    catalogueFailed,
    refreshVersion,
    parents,
    childOptions,
    businessName,
    loading,
    error,
    busy,
    queue,
    pending,
    pendingFailed,
    optionsFailed,
    activeProducts,
    charging,
    setError,
    setBusy,
    setQueue,
    load,
  } = usePackageList();

  const backlog = useBacklogDraw({ setError, reload: load });

  const {
    notReceived,
    openNotReceived,
    confirming,
    setConfirming,
    confirmError,
    cancelling,
    setCancelling,
    confirmStart,
    setConfirmStart,
    confirmPurchase,
    cancelPurchase,
  } = usePurchaseActions({ setBusy, setError, reload: load, onActivated: backlog.offer });

  const extend = useExtend({ setBusy, reload: load, onCovered: backlog.askAfterExtending });
  const { openExtend } = extend;

  const sale = useSale({
    setBusy,
    setError,
    reload: load,
    onActivated: backlog.offer,
    productName: (id) => products.find((p) => p.id === id)?.name ?? "The package",
    products,
    childOptions,
  });
  const { setSaleModal } = sale;

  const gen = useGenerateOffers({
    activeProducts,
    businessName,
    setQueue,
    setError,
    reload: load,
  });
  const { openGenerateAll, genBusy } = gen;
  const refund = useRefund({ setBusy, reload: load });
  const changeChild = useChangeChild({ setBusy, reload: load, childOptions });

  const endDate = useEndDate({ setBusy, reload: load, products, charging });

  const saleUnavailable = loading || pendingFailed || catalogueFailed || optionsFailed;
  const openChangeChild = loading || optionsFailed ? undefined : changeChild.openChangeChild;

  return (
    <div>
      <PageHeader title="Packages" />

      <ListNotices error={error} />

      {refund.canEdit && (pendingFailed || optionsFailed) && (
        <div role="alert" className="mb-4 text-body text-status-danger-text">
          Sales are unavailable because family details or pending offers could not be loaded.{" "}
          <Button variant="ghost" onClick={load} disabled={loading}>Retry</Button>
        </div>
      )}
      <NotReceivedSaved form={notReceived} />
      <PendingPanel
        refreshVersion={refreshVersion}
        busy={busy}
        setConfirming={setConfirming}
        openNotReceived={openNotReceived}
        setCancelling={setCancelling}
        canEdit={refund.canEdit}
        openChangeChild={openChangeChild}
      />

      <HeldTable
        refreshVersion={refreshVersion}
        saleDisabled={busy || saleUnavailable}
        busy={busy}
        openExtend={openExtend}
        setCancelling={setCancelling}
        setSaleModal={setSaleModal}
        canEdit={refund.canEdit}
        openRefund={refund.openRefund}
        openReverse={refund.openReverse}
        checkBacklog={(p) => backlog.check(p.id, p.name)}
        checking={backlog.checking}
        openChangeChild={openChangeChild}
        endDate={reviewEnabled ? undefined : endDate}
        action={
          <Button variant="outline" onClick={openGenerateAll} disabled={genBusy || loading}>
            {genBusy ? "Loading…" : "Generate renewal offers"}
          </Button>
        }
      />

      {refund.canEdit && <>
      <SaleModal
        unavailable={saleUnavailable}
        form={sale}
        parents={parents}
        activeProducts={activeProducts}
        busy={busy}
        pending={pending}
      />

      <ConfirmPaymentModal
        confirming={confirming}
        confirmError={confirmError}
        confirmStart={confirmStart}
        setConfirmStart={setConfirmStart}
        busy={busy}
        setConfirming={setConfirming}
        confirmPurchase={confirmPurchase}
      />

      <NotReceivedModal form={notReceived} after="The package doesn’t start." />

      {!reviewEnabled && <BacklogDrawModal form={backlog} />}

      <CancelModal
        cancelling={cancelling}
        busy={busy}
        setCancelling={setCancelling}
        cancelPurchase={cancelPurchase}
      />

      <ChangeChildModal form={changeChild} busy={busy} />

      {!reviewEnabled && <EndDateModal form={endDate} busy={busy} charging={charging} />}

      <RefundModal form={refund} busy={busy} />
      <ReverseRefundModal form={refund} busy={busy} />

      <ExtendModal form={extend} busy={busy} />

      <GenerateOffersModal form={gen} activeProducts={activeProducts} />

      <WhatsAppQueue
        open={queue.length > 0}
        onClose={() => setQueue([])}
        title="Send the renewal links"
        intro={
          <>
            {queue.length} offer{queue.length === 1 ? "" : "s"} created and
            emailed. Each click opens a pre-filled WhatsApp chat in a new tab —{" "}
            <b>you still press Send there</b>.
          </>
        }
        rows={queue}
        onOpenChat={(id) => {
          const row = queue.find((q) => q.id === id);
          if (row?.link) window.open(row.link, "_blank", "noopener,noreferrer");
        }}
      />
      </>}
    </div>
  );
}
