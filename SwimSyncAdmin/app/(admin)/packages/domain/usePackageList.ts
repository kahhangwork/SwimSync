
import { useEffect, useState } from "react";
import type { WaQueueRow } from "@/components/WhatsAppQueue";
import { ROW_LIMIT } from "../constants";
import type { Category, ChildOption, Product, Purchase, ParentOption, LiveRefund } from "../types";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { loadAllProducts } from "../dao/productPage.rpc";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import {
  mapCategories,
  childrenByParent,
  childOptionsByParent,
  refundsByPackage,
  mapPurchases,
  mapParents,
  pendingPurchases,
  supersededPurchases,
  heldPurchases,
  heldMatching,
  activeProducts,
} from "./packageRows";

export type TenantReferral = {
  enabled: boolean;
  type: "percent" | "amount" | null;
  value: number | null;
};

export function usePackageList() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalogueFailed, setCatalogueFailed] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [refunds, setRefunds] = useState<Map<string, LiveRefund> | null>(new Map());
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
  const [heldSearch, setHeldSearch] = useState("");
  const [capped, setCapped] = useState(false);
  const [queue, setQueue] = useState<(WaQueueRow & { link: string | null })[]>([]);
  const [showSuperseded, setShowSuperseded] = useState(false);

  const [refreshVersion, setRefreshVersion] = useState(0);
  const loadData = useGuardedLoad(async (isStale) => {
    setLoading(true);
    setError(null);

    const tenant = await rpc.myTenantId();
    if (isStale()) return;
    if (tenant) {
      const { data: t } = await repo.loadTenantSettings(tenant);
      if (isStale()) return;
      if (t?.display_name) setBusinessName(t.display_name);
      setTenantDefaultProduct(t?.default_package_product_id ?? null);
      setTenantReferral({
        enabled: !!t?.referral_enabled,
        type: (t?.referral_discount_type as "percent" | "amount" | null) ?? null,
        value: t?.referral_discount_value != null ? Number(t.referral_discount_value) : null,
      });
    }

    const [catRes, prodRes, purRes, ptRes, childRes, refRes] = await Promise.all([
      repo.loadCategories(),
      loadAllProducts().then(data => ({ data, error: null }), error => ({ data: null, error })),
      repo.loadPurchases(),
      repo.loadParentOptions(),
      repo.loadChildren(),
      repo.loadRefunds(),
    ]);

    if (isStale()) return;
    setCatalogueFailed(!prodRes.data);
    if (!prodRes.data) {
      console.error("package_products fetch failed", prodRes.error);
      setError("Couldn't load the package catalogue — please reload the page.");
    }

    const childMap = childrenByParent(childRes.data);
    setChildOptions(childOptionsByParent(childRes.data));
    setCategories(mapCategories(catRes.data));
    setProducts(prodRes.data ?? []);
    setCapped((purRes.data ?? []).length >= ROW_LIMIT);
    setPurchases(mapPurchases(purRes.data, childMap));
    setParents(mapParents(ptRes.data));
    if (refRes.error) console.error("package_refunds fetch failed", refRes.error);
    setRefunds(refRes.error ? null : refundsByPackage(refRes.data));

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

  const pending = pendingPurchases(purchases);
  const superseded = supersededPurchases(purchases);
  const held = heldPurchases(purchases);
  const heldMatches = heldMatching(held, heldSearch);
  const active = activeProducts(products);

  return {
    categories,
    products,
    catalogueFailed,
    refreshVersion,
    purchases,
    refunds,
    parents,
    childOptions,
    businessName,
    tenantDefaultProduct,
    tenantReferral,
    loading,
    error,
    busy,
    heldSearch,
    capped,
    queue,
    showSuperseded,
    pending,
    superseded,
    held,
    heldMatches,
    activeProducts: active,
    setError,
    setBusy,
    setQueue,
    setHeldSearch,
    setShowSuperseded,
    load,
    setProductActive,
    setProductSingleChild,
  };
}
