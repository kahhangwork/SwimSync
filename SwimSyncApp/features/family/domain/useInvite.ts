import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { useAppStore } from "@/store/useAppStore";
import { fetchReferrals, type ReferralRow } from "../dao/family.rpc";
import { buildReferralShareText, buildWhatsAppUrl } from "./referralShare";
import { copyText } from "./copyText";

export function useInvite(schoolId: string) {
  const showToast = useAppStore((s) => s.showToast);
  const [friends, setFriends] = useState<ReferralRow[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchReferrals().then(
      ({ data, error }) => {
        if (!alive) return;
        setFailed(Boolean(error));
        setFriends((data ?? []).filter((r) => r.tenant_id === schoolId));
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [schoolId]);

  async function share(school: string, referral: { code: string; discount: boolean; onInvoices: boolean }) {
    try {
      await Linking.openURL(buildWhatsAppUrl(buildReferralShareText(school, referral.code, referral.discount, referral.onInvoices)));
    } catch {
      showToast("WhatsApp could not be opened. Copy the code instead.", "error");
    }
  }

  async function copy(code: string) {
    const copied = await copyText(code);
    showToast(copied ? "Code copied." : "Long-press the code to copy it.", copied ? "success" : "info");
  }

  return { friends, failed, share, copy };
}
