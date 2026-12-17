import { useState, useEffect } from "react";
import { Platform } from "react-native";
import { useLocalSearchParams } from "expo-router";
import QRCode from "qrcode";
import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import { fetchPackageForPay, fetchInvoiceForPay } from "../dao/paynow.repo";
import type { Payee, PayeeTenant } from "../types";
import { embeddedTenant } from "./embeddedTenant";

export function usePayNow() {
  const { invoiceId, coachId, packageId } = useLocalSearchParams<{
    invoiceId: string;
    coachId: string;
    packageId: string;
  }>();

  const [netAmount, setNetAmount] = useState<number | null>(null);
  const [billingMonth, setBillingMonth] = useState<string | null>(null);
  const [packageName, setPackageName] = useState<string | null>(null);
  const [payee, setPayee] = useState<Payee | null>(null);
  const [loading, setLoading] = useState(true);
  const [dynamicQr, setDynamicQr] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [proxy, setProxy] = useState<{ type: "uen" | "mobile"; value: string } | null>(
    null
  );

  useEffect(() => {
    let stale = false;
    async function load() {
      setLoading(true);
      setNetAmount(null);
      setBillingMonth(null);
      setPackageName(null);
      setPayee(null);
      setDynamicQr(null);
      setReference(null);
      setProxy(null);

      let amount: number | null = null;
      let ref: string | null = null;
      let tenant: PayeeTenant | null = null;

      if (packageId) {
        const { data: pkg } = await fetchPackageForPay(packageId);
        if (stale) return;
        if (pkg) {
          amount = Number(pkg.amount_payable);
          ref = pkg.reference_number ?? null;
          setPackageName(pkg.name);
          tenant = embeddedTenant(pkg);
        }
      } else if (invoiceId) {
        const { data: inv } = await fetchInvoiceForPay(invoiceId);
        if (stale) return;
        if (inv) {
          amount = Number(inv.net_amount);
          ref = inv.reference_number ?? null;
          const [year, month] = inv.billing_month.split("-");
          const date = new Date(parseInt(year), parseInt(month) - 1, 1);
          setBillingMonth(
            date.toLocaleDateString("en-SG", { month: "long", year: "numeric" })
          );
          tenant = embeddedTenant(inv);
        }
      }

      if (amount !== null) setNetAmount(amount);
      setReference(ref);

      if (tenant) {
        setPayee({
          business_name: tenant.display_name ?? null,
          paynow_qr_url: tenant.paynow_qr_url ?? null,
        });

        const selected = selectPayNowProxy({
          paynow_uen: tenant.paynow_uen ?? null,
          paynow_mobile: tenant.paynow_mobile ?? null,
        });
        setProxy(selected);

        if (Platform.OS === "web" && selected && ref && amount !== null && amount > 0) {
          try {
            const payload = buildPayNowPayload({
              proxyType: selected.type,
              proxyValue: selected.value,
              amount,
              merchantName: tenant.display_name ?? "SwimSync",
              reference: ref,
            });
            const qr = await QRCode.toDataURL(payload, { width: 512, margin: 2 });
            if (stale) return;
            setDynamicQr(qr);
          } catch {
          }
        }
      }

      if (!stale) setLoading(false);
    }

    load();
    return () => {
      stale = true;
    };
  }, [invoiceId, packageId]);

  const businessName = payee?.business_name?.trim() || null;
  const showPayableId = !dynamicQr && !payee?.paynow_qr_url && !!proxy;
  const unconfigured = !dynamicQr && !payee?.paynow_qr_url && !proxy;

  return {
    netAmount,
    billingMonth,
    packageName,
    payee,
    loading,
    dynamicQr,
    reference,
    proxy,
    businessName,
    showPayableId,
    unconfigured,
  };
}
