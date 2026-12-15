import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import { signOut } from "../dao/profile.auth";

export function useParentProfile() {
  const session = useAppStore((s) => s.session);
  const clearSession = useAppStore((s) => s.clearSession);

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
    confirmLogout,
  };
}
