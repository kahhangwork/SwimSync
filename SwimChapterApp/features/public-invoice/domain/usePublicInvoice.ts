import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useLocalSearchParams } from "expo-router";
import QRCode from "qrcode";
import { confirmAction, showNotice } from "@/lib/confirm";
import { DEAD_LINK_ON_CLAIM } from "@/lib/paymentLinkText";
import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import { fetchPublicInvoice, postPublicInvoiceClaim } from "../dao/publicInvoice.api";
import type { PublicInvoice } from "../types";

export function usePublicInvoice() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [state, setState] = useState<"loading" | "not_found" | "failed" | "ready">("loading");
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function drawQr(inv: PublicInvoice) {
      const proxy = selectPayNowProxy(inv);
      if (inv.status === "outstanding" && inv.amount > 0 && proxy) {
        const payload = buildPayNowPayload({
          proxyType: proxy.type,
          proxyValue: proxy.value,
          amount: inv.amount,
          merchantName: inv.business_name,
          reference: inv.reference,
        });
        const dataUrl = await QRCode.toDataURL(payload, {
          width: 512,
          margin: 2,
        });
        if (!cancelled) setQrDataUrl(dataUrl);
      }
    }

    async function load() {
      try {
        const res = await fetchPublicInvoice(token);
        if (!res.ok) {
          if (!cancelled) setState(res.status === 404 ? "not_found" : "failed");
          return;
        }
        const inv: PublicInvoice = await res.json();
        if (cancelled) return;
        setInvoice(inv);
        setState("ready");

        await drawQr(inv).catch(() => undefined);
      } catch {
        if (!cancelled) setState("failed");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  function retry() {
    setState("loading");
    setAttempt((n) => n + 1);
  }

  function saveQr() {
    if (Platform.OS !== "web" || !qrDataUrl || !invoice) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `paynow-${invoice.reference}.png`;
    a.click();
  }

  const [claiming, setClaiming] = useState(false);

  function claimPaid() {
    if (!invoice || claiming) return;
    confirmAction(
      "Mark as paid?",
      "This tells your coach you've made the PayNow transfer. They'll confirm it against their bank account.",
      async () => {
        setClaiming(true);
        try {
          const res = await postPublicInvoiceClaim(token);
          if (res.status === 404) {
            const again = await fetchPublicInvoice(token);
            if (again.status === 404) {
              setState("not_found");
              showNotice("Payment not recorded", DEAD_LINK_ON_CLAIM);
              return;
            }
            const latest: PublicInvoice | null = again.ok ? await again.json() : null;
            if (latest && (latest.paid_claimed_at || latest.status !== invoice.status)) {
              setInvoice(latest);
              return;
            }
          }
          if (!res.ok) throw new Error("the claim was refused");
          const { paid_claimed_at } = await res.json();
          setInvoice((prev) =>
            prev ? { ...prev, paid_claimed_at } : prev,
          );
        } catch {
          showNotice("Not saved", "That could not be saved. Check your connection and press \"I've paid\" again.");
        } finally {
          setClaiming(false);
        }
      },
      "I've paid",
    );
  }

  return { state, retry, invoice, qrDataUrl, saveQr, claiming, claimPaid };
}
