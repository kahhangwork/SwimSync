import { useState, useCallback, useRef } from "react";
import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import {
  fetchParentId,
  fetchInvoices,
  fetchCreditNotes,
  fetchPackages,
  fetchProducts,
  fetchChildren,
  insertPackageRequest,
  cancelPackageRequest,
} from "../dao/billing.repo";
import { claimInvoicePaid, fetchLiveBalances } from "../dao/billing.rpc";
import { invokePackageEmail } from "../dao/billing.api";
import type { Tab, Invoice, ParentPackage, PackageProduct, CreditNote, ChildOption } from "../types";
import { invoicesOf, packagesOf, productsOf, childrenOf } from "./billingFormat";

export function useBilling() {
  const session = useAppStore((s) => s.session);
  const showToast = useAppStore((s) => s.showToast);
  const [activeTab, setActiveTab] = useState<Tab>("Invoices");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [packages, setPackages] = useState<ParentPackage[]>([]);
  const [products, setProducts] = useState<PackageProduct[]>([]);
  const [children, setChildren] = useState<ChildOption[]>([]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [packageError, setPackageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  function claimPaid(inv: Invoice) {
    if (claimingId === inv.id) return;
    confirmAction(
      "Mark as paid?",
      "This tells your coach you've made the PayNow transfer. They'll confirm it against their bank account.",
      async () => {
        setClaimingId(inv.id);
        const { data, error } = await claimInvoicePaid(inv.id);
        setClaimingId(null);
        if (error) {
          showToast("Couldn't record that — please try again.", "error");
          return;
        }
        setInvoices((prev) =>
          prev.map((row) =>
            row.id === inv.id
              ? { ...row, paid_claimed_at: data as string }
              : row
          )
        );
        showToast("Noted — your coach will confirm the payment.", "success");
      },
      "I've paid"
    );
  }

  const loadToken = useRef(0);

  const loadData = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    setLoading(true);

    const { data: parent } = await fetchParentId(session);
    if (!current()) return;

    if (!parent) {
      setLoading(false);
      return;
    }
    setParentId(parent.id);

    const [invoicesRes, creditNotesRes, packagesRes, liveRes, productsRes, childrenRes] =
      await Promise.all([
        fetchInvoices(parent.id),

        fetchCreditNotes(parent.id),

        fetchPackages(),

        fetchLiveBalances(),

        fetchProducts(),

        fetchChildren(parent.id),
      ]);
    if (!current()) return;

    setInvoices(invoicesOf(invoicesRes.data));
    setCreditNotes(creditNotesRes.data ?? []);

    const kids = childrenOf(childrenRes.data);
    setChildren(kids);
    setPackages(packagesOf(packagesRes.data, liveRes.data, kids));

    if (productsRes.error) {
      console.error("package_products fetch failed", productsRes.error);
      showToast("Couldn't load the packages for sale — please try again.", "error");
    }
    setProducts(productsOf(productsRes.data));

    setLoading(false);
  }, [session]);

  const requestPackage = useCallback(
    async (product: PackageProduct, studentId: string | null = null) => {
      if (!parentId) return;
      if (product.single_child && !studentId) {
        setPackageError("Choose which child this package is for.");
        return;
      }
      setRequestingId(product.id);
      setPackageError(null);
      const { data, error } = await insertPackageRequest(
        parentId,
        product.id,
        product.single_child ? studentId : null
      );
      setRequestingId(null);
      if (error || !data) {
        setPackageError(
          error?.code === "23514"
            ? error.message
            : "Could not request that package. Please try again."
        );
        return;
      }
      invokePackageEmail(data.id)
        .catch(() => {});
      await loadData();
      router.push(`/(parent)/billing/paynow?packageId=${data.id}`);
    },
    [parentId, loadData]
  );

  const cancelRequest = useCallback(
    (pkg: ParentPackage) => {
      const message = pkg.offered_by
        ? `Discard the package ${pkg.business_name} prepared for you? To get it back you will need to ask them to prepare it again.`
        : "Discard this package request? You can request a package again at any time.";
      confirmAction(
        "Discard package?",
        message,
        async () => {
          setPackageError(null);
          const { error } = await cancelPackageRequest(pkg.id);
          if (error) {
            setPackageError("Could not cancel that request.");
            return;
          }
          loadData();
        },
        "Discard"
      );
    },
    [loadData]
  );

  return {
    activeTab,
    setActiveTab,
    invoices,
    creditNotes,
    packages,
    products,
    familyChildren: children,
    requestingId,
    packageError,
    loading,
    claimingId,
    claimPaid,
    loadData,
    requestPackage,
    cancelRequest,
  };
}
