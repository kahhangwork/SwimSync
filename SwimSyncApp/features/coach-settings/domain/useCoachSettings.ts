import { useState, useCallback, useRef } from "react";
import { Platform, Linking } from "react-native";
import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import { COACH_GUIDES_URL } from "@/lib/guides";
import { ADMIN_PANEL_URL } from "../constants";
import {
  fetchCoach,
  fetchTenantPaynow,
  fetchProfileRole,
  fetchCanEditBilling,
} from "../dao/coachSettings.repo";
import { signOut } from "../dao/coachSettings.auth";

export function useCoachSettings() {
  const session = useAppStore((s) => s.session);
  const clearSession = useAppStore((s) => s.clearSession);
  const showToast = useAppStore((s) => s.showToast);

  const [schoolName, setSchoolName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canEditBilling, setCanEditBilling] = useState(false);
  const [hasPaynowId, setHasPaynowId] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [schoolFailed, setSchoolFailed] = useState(false);

  const loadToken = useRef(0);

  const loadCoach = useCallback(async () => {
    if (!session) return;
    const token = ++loadToken.current;
    const current = () => token === loadToken.current;
    try {
      const { data } = await fetchCoach(session);
      if (!current() || !data) return;

      const [{ data: tenant, error: tenantError }, { data: profile }, { data: mayBill }] = await Promise.all([
        fetchTenantPaynow(data.tenant_id),
        fetchProfileRole(session),
        fetchCanEditBilling(data.tenant_id),
      ]);
      if (!current()) return;

      setSchoolFailed(Boolean(tenantError));
      setSchoolName(tenant?.display_name ?? null);
      setHasPaynowId(
        Boolean(tenant?.paynow_uen?.trim() || tenant?.paynow_mobile?.trim())
      );
      setIsAdmin(profile?.role === "tenant_admin");
      setCanEditBilling(mayBill === true);
    } finally {
      if (current()) setLoaded(true);
    }
  }, [session]);

  function openAdminPanel() {
    if (Platform.OS === "web") {
      window.open(ADMIN_PANEL_URL, "_blank", "noopener,noreferrer");
      return;
    }
    Linking.openURL(ADMIN_PANEL_URL);
  }

  async function openGuides() {
    try {
      await Linking.openURL(COACH_GUIDES_URL);
    } catch {
      showToast("The guides could not be opened.", "error");
    }
  }

  async function handleLogout() {
    await signOut();
    clearSession();
    router.replace("/(auth)/login");
  }

  function confirmLogout() {
    confirmAction(
      "Sign Out",
      "Are you sure you want to sign out?",
      handleLogout,
      "Sign Out"
    );
  }

  return {
    session,
    loaded,
    isAdmin,
    canEditBilling,
    schoolName,
    schoolFailed,
    runsSchool: isAdmin || canEditBilling,
    hasPaynowId,
    loadCoach,
    openAdminPanel,
    openGuides,
    confirmLogout,
  };
}
