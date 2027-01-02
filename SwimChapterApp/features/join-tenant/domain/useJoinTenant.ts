import { useState } from "react";
import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { discountedFirst } from "@/lib/referralPromise";
import { fetchChargeTerms, fetchDiscountsOnSale, fetchReferralTerms } from "../dao/joinTenant.repo";
import { joinTenantByCode } from "../dao/joinTenant.rpc";

export function useJoinTenant() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  async function handleJoin() {
    const entered = code.trim();
    if (!entered) {
      showToast("Enter the code your coach gave you.", "error");
      return;
    }

    setLoading(true);
    const { data, error } = await joinTenantByCode(entered);

    if (error) {
      setLoading(false);
      showToast(error.message || "That code was not recognised.", "error");
      return;
    }

    const joined = Array.isArray(data) ? data[0] : data;
    const name = joined?.display_name ?? "your coach";
    const discounted = joined?.referred === true ? await discountedFirst(fetchReferralTerms(joined.tenant_id), fetchDiscountsOnSale(joined.tenant_id), fetchChargeTerms(joined.tenant_id)) : null;
    setLoading(false);
    showToast(
      discounted
        ? `You've joined ${name}. Your ${discounted} is discounted!`
        : `You've joined ${name}.`,
      "success",
    );
    router.back();
  }

  return {
    code,
    setCode,
    loading,
    handleJoin,
  };
}
