import { useState } from "react";
import { friendlyAuthError } from "@/lib/authErrors";
import { useAppStore } from "@/store/useAppStore";
import { resetPasswordForEmail } from "../dao/forgotPassword.auth";
import { resetRedirectTo } from "./resetRedirectTo";

export function useForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  async function handleSend() {
    if (!email.trim()) {
      showToast("Please enter your email address.", "error");
      return;
    }

    setLoading(true);

    const { error } = await resetPasswordForEmail(email.trim(), {
      redirectTo: resetRedirectTo(),
    });

    setLoading(false);

    if (error) {
      showToast(friendlyAuthError(error), "error");
      return;
    }

    setSent(true);
  }

  return {
    email,
    setEmail,
    loading,
    sent,
    handleSend,
  };
}
