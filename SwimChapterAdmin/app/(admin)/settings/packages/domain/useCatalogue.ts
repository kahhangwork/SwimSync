import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { loadAllProducts } from "@/app/(admin)/packages/dao/productPage.rpc";
import * as repo from "@/app/(admin)/packages/dao/packages.repo";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import { mapCategories } from "@/app/(admin)/packages/domain/packageRows";
import type { Category, Product } from "@/app/(admin)/packages/types";
import type { TenantReferral } from "../types";

export function useCatalogue(tenantId: string) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tenantReferral, setTenantReferral] = useState<TenantReferral>({ enabled: false, type: null, value: null });
  const [charging, setCharging] = useState<boolean | null>(null);
  const [catalogueFailed, setCatalogueFailed] = useState(false);
  const [choicesFailed, setChoicesFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const loadData = useGuardedLoad(async (isStale) => {
    setLoading(true);
    setError(null);
    const [catalogue, types, settings, terms] = await Promise.all([
      loadAllProducts().catch((failure) => {
        console.error("package_products fetch failed", failure);
        return null;
      }),
      Promise.resolve(repo.loadCategories()).catch(() => null),
      Promise.resolve(repo.loadTenantSettings(tenantId)).catch(() => null),
      Promise.resolve(readChargeTerms(tenantId)).catch(() => null),
    ]);
    if (isStale()) return;
    const classTypes = types?.error ? null : types?.data ?? null;
    const tenant = settings?.error ? null : settings?.data ?? null;
    setProducts(catalogue ?? []);
    setCatalogueFailed(!catalogue);
    setCategories(mapCategories(classTypes));
    setCharging(terms && !terms.error ? terms.data?.enabled === true : null);
    if (tenant) {
      setTenantReferral({
        enabled: !!tenant.referral_enabled,
        type: tenant.referral_discount_type as TenantReferral["type"],
        value: tenant.referral_discount_value === null ? null : Number(tenant.referral_discount_value),
      });
    }
    setChoicesFailed(!classTypes || !tenant);
    setLoading(false);
  });

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function load() {
    setRefreshVersion((version) => version + 1);
    return loadData();
  }

  async function change(write: PromiseLike<{ error: { code: string; message: string } | null }>) {
    setBusy(true);
    const refused = await Promise.resolve(write).then((reply) => reply.error, () => ({ code: "", message: "" }));
    setBusy(false);
    if (refused) {
      setError(refused.code === "23514" ? refused.message : "Could not update that package.");
      return;
    }
    await load();
  }

  return {
    products,
    categories,
    tenantReferral,
    charging,
    catalogueFailed,
    choicesFailed,
    loading,
    busy,
    error,
    refreshVersion,
    setBusy,
    load,
    setProductActive: (p: Product, active: boolean) => change(repo.updateProductActive(p.id, active)),
    setProductSingleChild: (p: Product, single: boolean) => change(repo.updateProductSingleChild(p.id, single)),
  };
}
