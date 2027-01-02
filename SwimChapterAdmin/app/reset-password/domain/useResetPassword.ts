import { useEffect, useState } from "react";
import {
  getSession,
  onAuthStateChange,
  signOut,
  updatePassword,
} from "../dao/resetPassword.repo";
import { accountEmailOf } from "./accountEmail";
import { readTwoStep } from "@/lib/twoStep.auth";

export function useResetPassword() {
  const [status, setStatus] = useState<"checking" | "code" | "valid" | "invalid">(
    "checking"
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  async function askForCode() {
    const { value } = await readTwoStep();
    setStatus(value === "needs_code" ? "code" : value === "signed_out" ? "invalid" : "valid");
  }

  useEffect(() => {
    let settled = false;
    const settle = (ok: boolean, session?: unknown) => {
      if (!settled) {
        settled = true;
        if (!ok) return setStatus("invalid");
        setEmail(accountEmailOf(session));
        setTimeout(() => void askForCode(), 0);
      }
    };

    if (
      typeof window !== "undefined" &&
      /error=/.test(window.location.hash)
    ) {
      settle(false);
      return;
    }

    getSession().then(({ data }) => {
      if (data.session) settle(true, data.session);
    });
    const {
      data: { subscription },
    } = onAuthStateChange((_event, session) => {
      if (session) settle(true, session);
    });
    const timer = setTimeout(() => settle(false), 3000);

    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!password || !confirm) {
      setError("Please enter and confirm your new password.");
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
      if (updErr.code === "insufficient_aal") setStatus("code");
      else setError(updErr.message);
      return;
    }
    await signOut();
    setLoading(false);
    setDone(true);
  }

  return {
    status,
    email,
    password,
    setPassword,
    confirm,
    setConfirm,
    error,
    loading,
    done,
    handleReset,
    codeDone: () => setStatus("valid"),
  };
}
