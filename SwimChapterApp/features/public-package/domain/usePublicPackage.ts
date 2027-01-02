import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useLocalSearchParams } from "expo-router";
import QRCode from "qrcode";
import { confirmAction, showNotice } from "@/lib/confirm";
import { DEAD_LINK_ON_CLAIM } from "@/lib/paymentLinkText";
import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import { fetchPublicPackage, postPublicPackageClaim } from "../dao/publicPackage.api";
import type { PublicPackage } from "../types";

export function usePublicPackage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [state, setState] = useState<"loading" | "not_found" | "failed" | "ready">("loading");
  const [pkg, setPkg] = useState<PublicPackage | null>(null);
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
    async function drawQr(p: PublicPackage) {
      const proxy = selectPayNowProxy(p);
      if (p.status === "pending" && p.amount > 0 && proxy) {
        const payload = buildPayNowPayload({
          proxyType: proxy.type,
          proxyValue: proxy.value,
          amount: p.amount,
          merchantName: p.business_name,
          reference: p.reference,
        });
        const dataUrl = await QRCode.toDataURL(payload, { width: 512, margin: 2 });
        if (!cancelled) setQrDataUrl(dataUrl);
      }
    }

    async function load() {
      try {
        const res = await fetchPublicPackage(token);
        if (!res.ok) {
          if (!cancelled) setState(res.status === 404 ? "not_found" : "failed");
          return;
        }
        const p: PublicPackage = await res.json();
        if (cancelled) return;
        setPkg(p);
        setState("ready");

        await drawQr(p).catch(() => undefined);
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
    if (Platform.OS !== "web" || !qrDataUrl || !pkg) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `paynow-${pkg.reference}.png`;
    a.click();
  }

  const [claiming, setClaiming] = useState(false);

  function claimPaid() {
    if (!pkg || claiming) return;
    confirmAction(
      "Mark as paid?",
      "This tells your coach you've made the PayNow transfer. They'll confirm it against their bank account, and your package activates then.",
      async () => {
        setClaiming(true);
        try {
          const res = await postPublicPackageClaim(token);
          if (res.status === 404) {
            const again = await fetchPublicPackage(token);
            if (again.status === 404) {
              setState("not_found");
              showNotice("Payment not recorded", DEAD_LINK_ON_CLAIM);
              return;
            }
            const latest: PublicPackage | null = again.ok ? await again.json() : null;
            if (latest && (latest.paid_claimed_at || latest.status !== pkg.status)) {
              setPkg(latest);
              return;
            }
          }
          if (!res.ok) throw new Error("the claim was refused");
          const { paid_claimed_at } = await res.json();
          setPkg((prev) => (prev ? { ...prev, paid_claimed_at } : prev));
        } catch {
          showNotice("Not saved", "That could not be saved. Check your connection and press \"I've paid\" again.");
        } finally {
          setClaiming(false);
        }
      },
      "I've paid",
    );
  }

  return { state, retry, pkg, qrDataUrl, saveQr, claiming, claimPaid };
}
