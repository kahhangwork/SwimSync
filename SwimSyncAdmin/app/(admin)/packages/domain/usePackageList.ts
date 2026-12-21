
import { useEffect, useState } from "react";
import type { WaQueueRow } from "@/components/WhatsAppQueue";
import { loadAllPending } from "../dao/purchasePage.rpc";
import type { Category, ChildOption, Product, Purchase, ParentOption } from "../types";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { loadAllProducts } from "../dao/productPage.rpc";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import {
  mapCategories,
  childOptionsByParent,
  mapParents,
  activeProducts,
} from "./packageRows";

export type TenantReferral = {
  enabled: boolean;
  type: "percent" | "amount" | null;
  value: number | null;
};

export function usePackageList() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [defaultsReady, setDefaultsReady] = useState(false);
  const [categoriesFailed, setCategoriesFailed] = useState(false);
  const [defaultsFailed, setDefaultsFailed] = useState(false);
  const [catalogueFailed, setCatalogueFailed] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [pendingFailed, setPendingFailed] = useState(false);
  const [pending, setPending] = useState<Purchase[]>([]);
  const [parents, setParents] = useState<ParentOption[]>([]);
  const [childOptions, setChildOptions] = useState<Map<string, ChildOption[]>>(new Map());
  const [businessName, setBusinessName] = useState("your swim school");
  const [tenantDefaultProduct, setTenantDefaultProduct] = useState<string | null>(null);
  const [tenantReferral, setTenantReferral] = useState<TenantReferral>({
    enabled: false,
    type: null,
    value: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<(WaQueueRow & { link: string | null })[]>([]);

  const [refreshVersion, setRefreshVersion] = useState(0);
  const loadData = useGuardedLoad(async (isStale) => {
    setLoading(true);
    setError(null);

    const tenant = await Promise.resolve().then(() => rpc.myTenantId()).catch(() => null);
    if (isStale()) return;
    const [settings, catRes, prodRes, purRes, ptRes, childRes] = await Promise.all([
      tenant ? Promise.resolve().then(() => repo.loadTenantSettings(tenant)).catch(() => null) : null,
      Promise.resolve().then(() => repo.loadCategories()).catch(() => null),
      loadAllProducts().then(data => ({ data, error: null }), error => ({ data: null, error })),
      loadAllPending().then(data => ({ data, error: null }), error => ({ data: null, error })),
      Promise.resolve().then(() => repo.loadParentOptions()).catch(() => null),
      Promise.resolve().then(() => repo.loadChildren()).catch(() => null),
    ]);

    if (isStale()) return;
    const t = settings?.error ? null : settings?.data;
    if (t) {
      if (t?.display_name) setBusinessName(t.display_name);
      setTenantDefaultProduct(t?.default_package_product_id ?? null);
      setTenantReferral({
        enabled: !!t?.referral_enabled,
        type: (t?.referral_discount_type as "percent" | "amount" | null) ?? null,
        value: t?.referral_discount_value != null ? Number(t.referral_discount_value) : null,
      });
    }
    setDefaultsReady(true);
    setDefaultsFailed(!t);
    setCategoriesFailed(!!catRes?.error || !catRes?.data);
    setCatalogueFailed(!prodRes.data);
    if (!prodRes.data) {
      console.error("package_products fetch failed", prodRes.error);
      setError("Couldn't load the package catalogue — please reload the page.");
    }

    setOptionsFailed(!!childRes?.error || !childRes?.data || !!ptRes?.error || !ptRes?.data);
    setChildOptions(childOptionsByParent(childRes?.data ?? null));
    setCategories(mapCategories(catRes?.data ?? null));
    setProducts(prodRes.data ?? []);
    if (!purRes.data) console.error("Pending offers could not load", purRes.error);
    setPendingFailed(!purRes.data);
    setPending(purRes.data ?? []);
    setParents(mapParents(ptRes?.data ?? null));

    setLoading(false);
  });

  useEffect(() => {
    loadData();
  }, [loadData]);

  function load() {
    setRefreshVersion(version => version + 1);
    return loadData();
  }

  async function setProductActive(p: Product, active: boolean) {
    setBusy(true);
    const { error: err } = await repo.updateProductActive(p.id, active);
    setBusy(false);
    if (err) {
      setError("Could not update that package.");
      return;
    }
    await load();
  }

  async function setProductSingleChild(p: Product, singleChild: boolean) {
    setBusy(true);
    const { error: err } = await repo.updateProductSingleChild(p.id, singleChild);
    setBusy(false);
    if (err) {
      setError("Could not update that package.");
      return;
    }
    await load();
  }

  const active = activeProducts(products);

  return {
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
    activeProducts: active,
    setError,
    setBusy,
    setQueue,
    load,
    setProductActive,
    setProductSingleChild,
  };
}
