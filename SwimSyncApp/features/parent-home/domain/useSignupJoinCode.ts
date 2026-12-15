import { useEffect } from "react";
import type { useParentHome } from "./useParentHome";
import { fetchSignupJoinCode, clearSignupJoinCode } from "../dao/parentHome.repo";
import { joinTenantByCode } from "../dao/parentHome.rpc";

type Home = ReturnType<typeof useParentHome>;

export function useSignupJoinCode(
  session: Home["session"],
  showToast: Home["showToast"],
  loadData: Home["loadData"]
) {
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      const { data: p } = await fetchSignupJoinCode(session);
      if (cancelled || !p?.signup_join_code) return;
      const { data, error } = await joinTenantByCode(p.signup_join_code);
      await clearSignupJoinCode(p.id);
      if (cancelled || error) return;
      const joined = Array.isArray(data) ? data[0] : data;
      const name = joined?.display_name ?? "your coach";
      showToast(
        joined?.referred
          ? `Joined ${name}. Your first package is discounted!`
          : `Joined ${name}.`,
        "success",
      );
      loadData();
    })();
    return () => {
      cancelled = true;
    };
  }, [session, showToast, loadData]);
}
