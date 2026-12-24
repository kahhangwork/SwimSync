import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { cancelPackageRequest, insertPackageRequest } from "../dao/family.repo";
import { emailPackageRequest } from "../dao/family.api";
import type { Product } from "../types";

const REFUSED_WITH_REASON = "23514";

export function useBuy(parentId: string, reload: () => Promise<boolean>) {
  const showToast = useAppStore((s) => s.showToast);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function order(product: Product, childId: string | null): Promise<string | null> {
    if (saving) return null;
    setSaving(true);
    setProblem(null);
    const { data, error } = await insertPackageRequest(parentId, product.id, product.oneChild ? childId : null);
    if (error || !data) {
      setSaving(false);
      setProblem(error?.code === REFUSED_WITH_REASON ? error.message : "That could not be ordered. Check your connection and try again.");
      return null;
    }
    const { error: emailError } = await emailPackageRequest(data.id).catch((e: unknown) => ({ error: e }));
    if (emailError) console.warn("the package email was not sent");
    if (!(await reload())) showToast("Your order is saved. Open Payments again to pay.", "success");
    setSaving(false);
    return data.id;
  }

  async function cancel(packageId: string, claimedAt: string | null): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    const { data, error } = await cancelPackageRequest(packageId, claimedAt);
    await reload();
    setSaving(false);
    const done = !error && (data ?? []).length > 0;
    if (error) showToast("That could not be cancelled. Check your connection and try again.", "error");
    else if (!done) showToast("This package has changed, so it was not cancelled.", "error");
    else showToast("Package cancelled.", "success");
    return done;
  }

  return { saving, problem, order, cancel, clear: () => setProblem(null) };
}
