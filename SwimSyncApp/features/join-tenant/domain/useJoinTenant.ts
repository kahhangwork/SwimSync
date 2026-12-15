import { useState } from "react";
import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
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
    setLoading(false);

    if (error) {
      showToast(error.message || "That code was not recognised.", "error");
      return;
    }

    const joined = Array.isArray(data) ? data[0] : data;
    const name = joined?.display_name ?? "your coach";
    showToast(
      joined?.referred
        ? `You've joined ${name}. Your first package is discounted!`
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
