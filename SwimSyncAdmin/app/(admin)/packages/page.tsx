"use client";


import { usePermissions } from "@/components/PermissionsProvider";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { WhatsAppQueue } from "@/components/WhatsAppQueue";
import { usePackageList } from "./domain/usePackageList";
import { useCategories } from "./domain/useCategories";
import { usePurchaseActions } from "./domain/usePurchaseActions";
import { useProductForm } from "./domain/useProductForm";
import { useExtend } from "./domain/useExtend";
import { useSale } from "./domain/useSale";
import { useBacklogDraw } from "./domain/useBacklogDraw";
import { useGenerateOffers } from "./domain/useGenerateOffers";
import { useLowSettings } from "./domain/useLowSettings";
import { useRefund } from "./domain/useRefund";
import { useChangeChild } from "./domain/useChangeChild";
import { ListNotices } from "./ui/ListNotices";
import { ProductModal } from "./ui/ProductModal";
import { ExtendModal } from "./ui/ExtendModal";
import { SaleModal } from "./ui/SaleModal";
import { GenerateOffersModal } from "./ui/GenerateOffersModal";
import { CategoriesSection } from "./ui/CategoriesSection";
import { ConfirmPaymentModal } from "./ui/ConfirmPaymentModal";
import { CancelModal } from "./ui/CancelModal";
import { BacklogDrawModal } from "./ui/BacklogDrawModal";
import { PendingPanel } from "./ui/PendingPanel";
import { ProductsTable } from "./ui/ProductsTable";
import { HeldTable } from "./ui/HeldTable";
import { LowSettingsCard } from "./ui/LowSettingsCard";
import { RefundModal, ReverseRefundModal } from "./ui/RefundModal";
import { ChangeChildModal } from "./ui/ChangeChildModal";

export default function PackagesPage() {
  const { status, tenantId, perms } = usePermissions();
  if (status !== "ready" || !tenantId || !["view", "edit"].includes(perms.levels.packages)) return null;
  return <Packages key={[tenantId, perms.levels.packages, perms.levels.operations].join("/")}
    operationsEdit={perms.levels.operations === "edit"} />;
}

function Packages({ operationsEdit }: { operationsEdit: boolean }) {
  const {
    categories,
    products,
    catalogueFailed,
    defaultsFailed,
    categoriesFailed,
    defaultsReady,
    refreshVersion,
    parents,
    childOptions,
    businessName,
    tenantDefaultProduct,
    tenantReferral,
    loading,
    error,
    busy,
    queue,
    pending,
    pendingFailed,
    optionsFailed,
    activeProducts,
    setError,
    setBusy,
    setQueue,
    load,
    setProductActive,
    setProductSingleChild,
  } = usePackageList();

  const backlog = useBacklogDraw({ setError, reload: load });

  const {
    newCategory,
    setNewCategory,
    addCategory,
    removeCategory,
    setCategoryDefault,
    setCategoryCapacity,
    setAllClassesDefault,
  } = useCategories({ setBusy, setError, reload: load });

  const {
    confirming,
    setConfirming,
    cancelling,
    setCancelling,
    confirmStart,
    setConfirmStart,
    confirmPurchase,
    cancelPurchase,
  } = usePurchaseActions({ setBusy, setError, reload: load, onActivated: backlog.offer });

  const productForm = useProductForm({ setBusy, reload: load });
  const { openProductModal } = productForm;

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

  const low = useLowSettings();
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
      <PendingPanel
        refreshVersion={refreshVersion}
        busy={busy}
        setConfirming={setConfirming}
        setCancelling={setCancelling}
        canEdit={refund.canEdit}
        openChangeChild={openChangeChild}
      />

      {(defaultsFailed || categoriesFailed) && (
        <div role="alert" className="mb-4 text-body text-status-danger-text">
          {categoriesFailed && <p>Could not load class categories.</p>}
          {defaultsFailed && <p>Could not load package defaults.</p>}
          <Button variant="ghost" onClick={load} disabled={loading}>Retry</Button>
        </div>
      )}
      {loading && !defaultsReady ? <p>Loading package defaults…</p> : <CategoriesSection
        categoriesFailed={categoriesFailed}
        catalogueFailed={catalogueFailed}
        defaultsFailed={defaultsFailed}
        readOnly={!operationsEdit}
        fallbackReadOnly={!refund.canEdit}
        categories={categories}
        activeProducts={activeProducts}
        tenantDefaultProduct={tenantDefaultProduct}
        busy={busy}
        newCategory={newCategory}
        setNewCategory={setNewCategory}
        addCategory={addCategory}
        removeCategory={removeCategory}
        setCategoryDefault={setCategoryDefault}
        setCategoryCapacity={setCategoryCapacity}
        setAllClassesDefault={setAllClassesDefault}
      />}

      <ProductsTable
        canEdit={refund.canEdit}
        refreshVersion={refreshVersion}
        catalogueFailed={catalogueFailed}
        reloadAll={load}
        products={products}
        loading={loading}
        busy={busy}
        setProductActive={setProductActive}
        setProductSingleChild={refund.canEdit ? setProductSingleChild : undefined}
        openProductModal={openProductModal}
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
        action={
          <Button variant="outline" onClick={openGenerateAll} disabled={genBusy || loading}>
            {genBusy ? "Loading…" : "Generate renewal offers"}
          </Button>
        }
      />

      <LowSettingsCard low={low} readOnly={!refund.canEdit} />

      {refund.canEdit && <>
      <ProductModal
        form={productForm}
        categories={categories}
        tenantReferral={tenantReferral}
        busy={busy}
      />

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
        confirmStart={confirmStart}
        setConfirmStart={setConfirmStart}
        busy={busy}
        setConfirming={setConfirming}
        confirmPurchase={confirmPurchase}
      />

      <BacklogDrawModal form={backlog} />

      <CancelModal
        cancelling={cancelling}
        busy={busy}
        setCancelling={setCancelling}
        cancelPurchase={cancelPurchase}
      />

      <ChangeChildModal form={changeChild} busy={busy} />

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
