import type { TermSource } from "@/app/(admin)/classes/domain/useTermChange";
import { loadRainPay, setRainPay } from "../dao/rainPay.repo";

export const RAIN_PAY: TermSource<boolean> = {
  read: async (tenantId) => {
    const { data, error } = await loadRainPay(tenantId);
    return { data: data && data.map((r) => ({ from: r.effective_from, value: r.pays_coach })), error };
  },
  save: (tenantId, value, from, expected, until) =>
    setRainPay({ p_tenant_id: tenantId, p_pays: value, p_from: from, p_expected: expected, p_until: until }),
};
