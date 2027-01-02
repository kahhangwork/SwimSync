
import { useEffect, useState } from "react";
import { useLessonReview } from "@/components/LessonReview";
import { useNotReceived } from "@/components/useNotReceived";
import { todayInSg } from "@/lib/lessonDates";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { defaultConfirmStart } from "./packageOffers";
import type { Purchase } from "../types";

type Shared = {
  setBusy: (b: boolean) => void;
  setError: (e: string | null) => void;
  reload: () => void;
  onActivated?: (packageId: string, packageName: string) => void;
};

export function usePurchaseActions({ setBusy, setError, reload, onActivated }: Shared) {
  const { enabled, review } = useLessonReview();
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Purchase | null>(null);
  const [cancelling, setCancelling] = useState<Purchase | null>(null);
  const [confirmStart, setConfirmStart] = useState("");
  const notReceived = useNotReceived((id, claimedAt) => rpc.markPackageNotReceived(id, claimedAt), reload);

  function openNotReceived(p: Purchase) {
    if (!p.paid_claimed_at) return;
    notReceived.open({ ...p, amount: p.amount_payable, paid_claimed_at: p.paid_claimed_at });
  }

  useEffect(() => {
    setConfirmError(null);
    setConfirmStart("");
    if (!confirming) return;
    let stale = false;
    void rpc
      .fetchSuggestedStart(confirming.parent_id, confirming.product_id, confirming.student_id)
      .then((suggested) => {
        if (stale) return;
        setConfirmStart((typed) => typed || defaultConfirmStart(confirming.start_date, suggested));
      });
    return () => {
      stale = true;
    };
  }, [confirming]);

  async function confirmPurchase(p: Purchase) {
    setBusy(true);
    if (enabled) {
      setConfirmError(null);
      const result = await review("activate", { package: p.id, start: confirmStart });
      setBusy(false);
      if (!result.confirmed) return setConfirmError(result.error);
      setConfirming(null);
    } else {
      const { error: err } = await repo.activatePendingPurchase(p.id, confirmStart || todayInSg());
      setBusy(false);
      setConfirming(null);
      if (err) {
        setError("Could not confirm that purchase.");
        return;
      }
    }
    rpc
      .invokePackageEmail({ type: "confirmed", package_id: p.id })
      .catch(() => {});

    (async () => {
      const { data: ref } = await repo.findConvertedReferral(p.id);
      if (!ref) return;
      const { data: reward } = await repo.findReferrerReward(ref.id);
      if (!reward) return;
      await rpc
        .invokePackageEmail({ type: "referral_reward", reward_id: reward.id })
        .catch(() => {});
    })().catch(() => {});

    reload();
    if (!enabled) onActivated?.(p.id, p.name);
  }

  async function cancelPurchase(p: Purchase) {
    setBusy(true);
    const { error: err } = await repo.cancelPurchase(p.id);
    setBusy(false);
    setCancelling(null);
    if (err) {
      setError("Could not cancel that package.");
      return;
    }
    reload();
  }

  return {
    notReceived,
    openNotReceived,
    confirming,
    setConfirming,
    cancelling,
    setCancelling,
    confirmStart,
    confirmError,
    setConfirmStart,
    confirmPurchase,
    cancelPurchase,
  };
}
