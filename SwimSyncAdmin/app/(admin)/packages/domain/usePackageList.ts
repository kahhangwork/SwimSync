
import { useEffect, useState } from "react";
import type { WaQueueRow } from "@/components/WhatsAppQueue";
import { loadAllPending } from "../dao/purchasePage.rpc";
import type { ChildOption, Product, Purchase, ParentOption } from "../types";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { loadAllProducts } from "../dao/productPage.rpc";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { readChargeTerms } from "@/lib/chargeTerms.repo";
import {
  childOptionsByParent,
  mapParents,
  activeProducts,
} from "./packageRows";

export function usePackageList() {
  const [catalogueFailed, setCatalogueFailed] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [pendingFailed, setPendingFailed] = useState(false);
  const [pending, setPending] = useState<Purchase[]>([]);
  const [parents, setParents] = useState<ParentOption[]>([]);
  const [childOptions, setChildOptions] = useState<Map<string, ChildOption[]>>(new Map());
  const [businessName, setBusinessName] = useState("your swim school");
  const [charging, setCharging] = useState(false);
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
    const [settings, prodRes, purRes, ptRes, childRes, terms] = await Promise.all([
      tenant ? Promise.resolve().then(() => repo.loadTenantSettings(tenant)).catch(() => null) : null,
      loadAllProducts().then(data => ({ data, error: null }), error => ({ data: null, error })),
      loadAllPending().then(data => ({ data, error: null }), error => ({ data: null, error })),
      Promise.resolve().then(() => repo.loadParentOptions()).catch(() => null),
      Promise.resolve().then(() => repo.loadChildren()).catch(() => null),
      tenant ? Promise.resolve().then(() => readChargeTerms(tenant)).catch(() => null) : null,
    ]);

    if (isStale()) return;
    const t = settings?.error ? null : settings?.data;
    if (t?.display_name) setBusinessName(t.display_name);
    setCharging(terms?.data?.enabled === true);
    setCatalogueFailed(!prodRes.data);
    if (!prodRes.data) {
      console.error("package_products fetch failed", prodRes.error);
      setError("Couldn't load the package catalogue — please reload the page.");
    }

    if (prodRes.data && tenant && (!terms || terms.error)) {
      setError("Couldn't check whether you charge for missed lessons, so packages with no end date are left out. Reload the page to try again.");
    }

    setOptionsFailed(!!childRes?.error || !childRes?.data || !!ptRes?.error || !ptRes?.data);
    setChildOptions(childOptionsByParent(childRes?.data ?? null));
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

  const active = activeProducts(products, charging);

  return {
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
    activeProducts: active,
    charging,
    setError,
    setBusy,
    setQueue,
    load,
  };
}
