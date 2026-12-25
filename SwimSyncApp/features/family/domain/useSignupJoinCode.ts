import { useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { discountedFirst } from "@/lib/referralPromise";
import { fetchChargeTerms, fetchProducts, fetchReferralTerms, fetchSignupJoinCode, clearSignupJoinCode } from "../dao/family.repo";
import { joinTenantByCode } from "../dao/family.rpc";

const CODE_REFUSED = "P0001";
const TRY_AGAIN = "Couldn't join your coach. Reopen the app to try again.";

export function useSignupJoinCode(
  session: { id: string } | null,
  loadData: () => Promise<unknown>
) {
  const showToast = useAppStore((s) => s.showToast);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const join = async () => {
      const { data: p } = await fetchSignupJoinCode(session);
      if (cancelled || !p?.signup_join_code) return;
      const { data, error } = await joinTenantByCode(p.signup_join_code);
      if (error) {
        if (cancelled) return;
        if (error.code !== CODE_REFUSED) {
          showToast(TRY_AGAIN, "error");
          return;
        }
        await clearSignupJoinCode(p.id);
        showToast(
          `Join code ${p.signup_join_code} didn't work. Tap Add child to enter the right one.`,
          "error",
        );
        return;
      }
      await clearSignupJoinCode(p.id);
      if (cancelled) return;
      const joined = Array.isArray(data) ? data[0] : data;
      const name = joined?.display_name ?? "your coach";
      const discounted = joined?.referred === true ? await discountedFirst(fetchReferralTerms(joined.tenant_id), fetchProducts([joined.tenant_id]), fetchChargeTerms([joined.tenant_id])) : null;
      if (cancelled) return;
      showToast(
        discounted
          ? `Joined ${name}. Your ${discounted} is discounted!`
          : `Joined ${name}.`,
        "success",
      );
      await loadData();
    };
    join().catch(() => {
      if (!cancelled) showToast(TRY_AGAIN, "error");
    });
    return () => {
      cancelled = true;
    };
  }, [session, showToast, loadData]);
}
