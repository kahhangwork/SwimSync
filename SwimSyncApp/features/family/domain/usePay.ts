import { useEffect, useState } from "react";
import { Platform } from "react-native";
import QRCode from "qrcode";
import { buildPayNowPayload, selectPayNowProxy } from "@/lib/paynow";
import { qrPicture } from "@/lib/qrPicture";
import { useAppStore } from "@/store/useAppStore";
import { fetchInvoiceForPay, fetchPackageForPay } from "../dao/family.repo";
import { claimInvoicePaid, claimPackagePaid } from "../dao/family.rpc";
import { copyText, savePicture } from "./copyText";

export type PayInfo = {
  amount: number;
  reference: string | null;
  payTo: string;
  payId: string | null;
  qr: string | null;
  picture: string | null;
  open: boolean;
};

type Source = { bill: "invoice" | "package"; id: string; shown: string };

async function readPay({ bill, id }: Pick<Source, "bill" | "id">): Promise<PayInfo | null> {
  const row =
    bill === "invoice"
      ? await fetchInvoiceForPay(id).then(({ data }) => data && { ...data, amount: data.net_amount, owed: data.status === "outstanding" })
      : await fetchPackageForPay(id).then(({ data }) => data && { ...data, amount: data.amount_payable, owed: data.status === "pending" });
  if (!row || !row.tenants) return null;
  const amount = Number(row.amount);
  const proxy = selectPayNowProxy(row.tenants);
  let qr: string | null = null;
  if (proxy && row.reference_number && amount > 0) {
    try {
      const payload = buildPayNowPayload({
        proxyType: proxy.type,
        proxyValue: proxy.value,
        amount,
        merchantName: row.tenants.display_name,
        reference: row.reference_number,
      });
      qr = Platform.OS === "web" ? await QRCode.toDataURL(payload, { width: 512, margin: 2 }) : qrPicture(payload);
    } catch {
      qr = null;
    }
  }
  return {
    amount,
    reference: row.reference_number,
    payTo: row.tenants.display_name,
    payId: proxy ? (proxy.type === "mobile" ? `+65 ${proxy.value}` : proxy.value) : null,
    qr,
    picture: qr ? null : row.tenants.paynow_qr_url,
    open: row.owed && !row.paid_claimed_at && amount > 0,
  };
}

export function usePay(source: Source, reload: () => Promise<unknown>) {
  const showToast = useAppStore((s) => s.showToast);
  const { bill, id, shown } = source;
  const [info, setInfo] = useState<PayInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    setInfo(null);
    setFailed(false);
    readPay({ bill, id }).then(
      (next) => {
        if (!alive) return;
        setInfo(next);
        setFailed(next === null);
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [bill, id, shown]);

  async function claim(): Promise<string | null> {
    setSaving(true);
    let problem: string | null = null;
    try {
      const { error } = await (bill === "invoice" ? claimInvoicePaid(id) : claimPackagePaid(id));
      if (error) problem = "That could not be saved. Check your connection and try again.";
    } catch {
      problem = "That could not be saved. Check your connection and try again.";
    }
    await reload();
    setSaving(false);
    if (!problem) showToast("Thanks. The school will confirm it.", "success");
    return problem;
  }

  async function copyId() {
    if (!info?.payId) return;
    const copied = await copyText(info.payId.replace("+65 ", ""));
    showToast(copied ? "PayNow ID copied." : `PayNow ID: ${info.payId}`, copied ? "success" : "info");
  }

  async function saveQr(): Promise<string | null> {
    if (!info?.qr) return null;
    const saved = await savePicture(info.qr, info.reference ?? "paynow");
    if (saved === "in photos") showToast("QR saved to your photos.", "success");
    const instead = info.payId ? "Or copy the PayNow ID and type in the amount and reference." : "";
    if (saved === "refused") return `SwimSync can't save to your photos. Allow it in your phone's settings, then try again. ${instead}`.trim();
    if (saved === "failed") return `The QR could not be saved. Try again. ${instead}`.trim();
    return null;
  }

  return { info, failed, saving, claim, copyId, saveQr };
}
