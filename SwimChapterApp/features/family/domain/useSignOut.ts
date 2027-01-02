import { router } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { confirmAction } from "@/lib/confirm";
import { signOut } from "../dao/family.auth";

export function useSignOut() {
  const session = useAppStore((s) => s.session);
  const clearSession = useAppStore((s) => s.clearSession);

  async function leave() {
    await signOut();
    clearSession();
    router.replace("/(auth)/login");
  }

  return {
    session,
    askSignOut: () => confirmAction("Sign out", "Are you sure you want to sign out?", leave, "Sign out"),
  };
}
