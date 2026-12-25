import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { friendlyAuthError } from "@/lib/authErrors";
import { useAppStore } from "@/store/useAppStore";
import { getSession, updatePassword, getUser, signOut } from "../dao/acceptInvite.auth";
import { fetchInvitedChildName, updateInvitedProfile } from "../dao/acceptInvite.repo";
import { recordInvitedPrivacy } from "../dao/acceptInvite.rpc";

export function useAcceptInvite() {
  const [fullName, setFullName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [passwordSaved, markSaved] = useState(false);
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
          "error",
        );
        router.replace("/(auth)/login");
        return;
      }

      const { data: kids } = await fetchInvitedChildName();
      setChildName(kids?.[0]?.full_name ?? null);
      setChecking(false);
    });
  }, []);

  async function leave() {
    await signOut();
    router.replace("/(auth)/login");
  }

  async function handleSetPassword() {
    if (!accepted) return;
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

    const canonical = contactNumber(phone);
    if (phone.trim() && !canonical) return setError(phoneError);
    setLoading(true);
    if (!passwordSaved) {
      const { error: updErr } = await updatePassword(password);
      if (updErr) {
        setLoading(false);
        setError(friendlyAuthError(updErr));
        return;
      }

      markSaved(true);
    }
    const { data: me } = await getUser();
    const result = me.user
      ? await updateInvitedProfile(me.user.id, {
          full_name: fullName.trim(),
          phone: canonical,
        })
      : null;
    if (!result || result.error) {
      setLoading(false);
      setError("Password saved. Try again to save your contact details, or sign in and edit your profile.");
      return;
    }

    const { error: privacyFailure } = await recordInvitedPrivacy();
    if (privacyFailure) {
      setLoading(false);
      setError("Password saved, but not your answer about the privacy policy. Try again, or sign in and we'll ask you there.");
      return;
    }

    setLoading(false);
    showToast("Password set. Please sign in.", "success");
    await leave();
  }

  return {
    accepted,
    accept: () => setAccepted(true),
    leave,
    fullName,
    setFullName,
    phone,
    setPhone,
    password,
    setPassword,
    passwordSaved,
    confirm,
    setConfirm,
    loading,
    checking,
    childName,
    error,
    handleSetPassword,
  };
}
