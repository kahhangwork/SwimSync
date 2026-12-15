import { useEffect, useState } from "react";
import {
  getSession,
  loadBusinessName,
  onAuthStateChange,
  signOut,
  updatePassword,
} from "../dao/acceptInvite.repo";

export function useAcceptInvite() {
  const [status, setStatus] = useState<"checking" | "valid" | "invalid">(
    "checking"
  );
  const [business, setBusiness] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let settled = false;
    const settle = (ok: boolean) => {
      if (!settled) {
        settled = true;
        setStatus(ok ? "valid" : "invalid");
      }
    };

    if (typeof window !== "undefined" && /error=/.test(window.location.hash)) {
      settle(false);
      return;
    }

    const loadBusiness = async () => {
      const { data } = await loadBusinessName();
      const t = Array.isArray(data?.tenants) ? data?.tenants[0] : data?.tenants;
      if (t?.display_name) setBusiness(t.display_name);
    };

    getSession().then(({ data }) => {
      if (data.session) {
        settle(true);
        loadBusiness();
      }
    });
    const {
      data: { subscription },
    } = onAuthStateChange((_event, session) => {
      if (session) {
        settle(true);
        loadBusiness();
      }
    });
    const timer = setTimeout(() => settle(false), 3000);

    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!password || !confirm) {
      setError("Please enter and confirm your password.");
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
      setError(updErr.message);
      return;
    }
    await signOut();
    setLoading(false);
    setDone(true);
  }

  return {
    status,
    business,
    password,
    setPassword,
    confirm,
    setConfirm,
    error,
    loading,
    done,
    handleSubmit,
  };
}
