"use client";

import { PageHeader } from "@/components/PageHeader";
import { usePermissions } from "@/components/PermissionsProvider";
import { useCatalogue } from "./domain/useCatalogue";
import { useProductForm } from "./domain/useProductForm";
import { CatalogueNotices } from "./ui/CatalogueNotices";
import { PackageSettingsForm } from "./ui/PackageSettingsForm";
import { ProductModal } from "./ui/ProductModal";
import { ProductsTable } from "./ui/ProductsTable";

export default function PackagesForSalePage() {
  const { status, tenantId, perms } = usePermissions();
  const level = perms.levels.packages;
  if (status !== "ready" || !tenantId || !["view", "edit"].includes(level)) return null;
  return <PackagesForSale key={`${tenantId}/${level}`} tenantId={tenantId} canEdit={level === "edit"} />;
}

function PackagesForSale({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const catalogue = useCatalogue(tenantId);
  const { products, catalogueFailed, loading, busy, refreshVersion, load } = catalogue;
  const productForm = useProductForm({ setBusy: catalogue.setBusy, reload: load });

  return (
    <div>
      <PageHeader title="Packages for sale" />
      <CatalogueNotices error={catalogue.error} choicesFailed={catalogue.choicesFailed} chargingFailed={!loading && catalogue.charging === null && products.some((p) => p.no_expiry)} loading={loading} reload={load} />
      {!loading && catalogue.charging === false && products.some((p) => p.is_active && p.no_expiry) && (
        <p role="status" className="mb-3 text-body text-status-warning-text">
          Packages with no end date aren&rsquo;t on sale, because you don&rsquo;t charge for missed lessons.
        </p>
      )}
      <ProductsTable
        canEdit={canEdit}
        refreshVersion={refreshVersion}
        catalogueFailed={catalogueFailed}
        reloadAll={load}
        products={products}
        loading={loading}
        busy={busy}
        setProductActive={catalogue.setProductActive}
        setProductSingleChild={catalogue.setProductSingleChild}
        openProductModal={loading || catalogue.choicesFailed ? undefined : productForm.openProductModal}
      />
      <PackageSettingsForm refreshVersion={refreshVersion} products={products} productsReady={!loading && !catalogueFailed} charging={catalogue.charging} />
      {canEdit && (
        <ProductModal
          form={productForm}
          categories={catalogue.categories}
          tenantReferral={catalogue.tenantReferral}
          charging={catalogue.charging === true}
          busy={busy}
        />
      )}
    </div>
  );
}
