import { useState } from "react";
import { sendResetEmail } from "../dao/forgotPassword.repo";

export function useForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    setLoading(true);
    const { error: resetError } = await sendResetEmail(
      email.trim(),
      `${window.location.origin}/reset-password`
    );
    setLoading(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSent(true);
  }

  return { email, setEmail, error, loading, sent, handleSend };
}
