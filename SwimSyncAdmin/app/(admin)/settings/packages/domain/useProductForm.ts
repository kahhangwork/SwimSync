
import { useState } from "react";
import * as repo from "@/app/(admin)/packages/dao/packages.repo";
import * as rpc from "@/app/(admin)/packages/dao/packages.rpc";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

type Shared = {
  setBusy: (b: boolean) => void;
  reload: () => void;
};

export function useProductForm({ setBusy, reload }: Shared) {
  const [productModal, setProductModal] = useState(false);
  const [pName, setPName] = useState("");
  const [pCategory, setPCategory] = useState("");
  const [pLessons, setPLessons] = useState("");
  const [pRate, setPRate] = useState("");
  const [pWeeks, setPWeeks] = useState("12");
  const [pNoEnd, setPNoEnd] = useState(false);
  const [pSingleChild, setPSingleChild] = useState(false);
  const [pRefOverride, setPRefOverride] = useState(false);
  const [pRefType, setPRefType] = useState<"percent" | "amount">("percent");
  const [pRefValue, setPRefValue] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  function openProductModal() {
    setPName("");
    setPCategory("");
    setPLessons("");
    setPRate("");
    setPWeeks("12");
    setPNoEnd(false);
    setPSingleChild(false);
    setPRefOverride(false);
    setPRefType("percent");
    setPRefValue("");
    setFormError(null);
    setProductModal(true);
  }

  async function saveProduct() {
    const name = pName.trim();
    if (!name) return setFormError("The package needs a name.");
    if (pLessons.trim() === "" || !Number.isInteger(Number(pLessons)) || Number(pLessons) <= 0)
      return setFormError("Lessons must be a whole number above zero.");
    if (pRate.trim() === "" || !Number.isFinite(Number(pRate)) || Number(pRate) <= 0)
      return setFormError("The rate per lesson must be above zero.");
    if (!pNoEnd && (pWeeks.trim() === "" || !Number.isInteger(Number(pWeeks)) || Number(pWeeks) <= 0))
      return setFormError("Validity must be a whole number of weeks.");
    if (pRefOverride) {
      if (pRefValue.trim() === "" || !Number.isFinite(Number(pRefValue)) || Number(pRefValue) < 0)
        return setFormError("The referral discount must be zero or more.");
      if (pRefType === "percent" && Number(pRefValue) > 100)
        return setFormError("A percentage discount cannot exceed 100.");
    }

    setBusy(true);
    setFormError(null);
    const tenant_id = await rpc.myTenantId();
    if (!tenant_id) {
      setBusy(false);
      return setFormError(NO_TENANT_MESSAGE);
    }
    const { error: err } = await repo.insertProduct({
      name,
      category_id: pCategory || null,
      lesson_count: Number(pLessons),
      rate_per_lesson: Number(pRate),
      validity_weeks: pNoEnd ? 12 : Number(pWeeks),
      no_expiry: pNoEnd,
      single_child: pSingleChild,
      referral_discount_type: pRefOverride ? pRefType : null,
      referral_discount_value: pRefOverride ? Number(pRefValue) : null,
      tenant_id,
    });
    setBusy(false);
    if (err) {
      setFormError("Could not create the package.");
      return;
    }
    setProductModal(false);
    reload();
  }

  return {
    productModal,
    setProductModal,
    pName,
    setPName,
    pCategory,
    setPCategory,
    pLessons,
    setPLessons,
    pRate,
    setPRate,
    pWeeks,
    setPWeeks,
    pNoEnd,
    setPNoEnd,
    pSingleChild,
    setPSingleChild,
    pRefOverride,
    setPRefOverride,
    pRefType,
    setPRefType,
    pRefValue,
    setPRefValue,
    formError,
    openProductModal,
    saveProduct,
  };
}

export type ProductForm = ReturnType<typeof useProductForm>;
