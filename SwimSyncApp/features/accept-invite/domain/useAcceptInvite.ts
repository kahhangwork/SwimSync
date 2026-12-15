import { useEffect, useState } from "react";
import { router } from "expo-router";
import { friendlyAuthError } from "@/lib/authErrors";
import { useAppStore } from "@/store/useAppStore";
import { getSession, updatePassword, getUser, signOut } from "../dao/acceptInvite.auth";
import { fetchInvitedChildName, updateInvitedProfile } from "../dao/acceptInvite.repo";

export function useAcceptInvite() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [childName, setChildName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    getSession().then(async ({ data: { session } }) => {
      if (!session) {
        showToast(
          "This invite link is invalid or has already been used. Ask your coach to send a new one.",
          "error"
        );
        router.replace("/(auth)/login");
        return;
      }

      const { data: kids } = await fetchInvitedChildName();
      setChildName(kids?.[0]?.full_name ?? null);
      setChecking(false);
    });
  }, []);

  async function handleSetPassword() {
    setError(null);
    if (!fullName.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (!password || !confirm) {
      setError("Please enter and confirm a password.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    const { error: updErr } = await updatePassword(password);
    if (updErr) {
      setLoading(false);
      setError(friendlyAuthError(updErr));
      return;
    }

    const { data: me } = await getUser();
    if (me.user) {
      await updateInvitedProfile(me.user.id, {
        full_name: fullName.trim(),
        phone: phone.trim() || null,
      });
    }

    await signOut();
    setLoading(false);
    showToast("Password set. Please sign in.", "success");
    router.replace("/(auth)/login");
  }

  return {
    fullName,
    setFullName,
    phone,
    setPhone,
    password,
    setPassword,
    confirm,
    setConfirm,
    loading,
    checking,
    childName,
    error,
    handleSetPassword,
  };
}
