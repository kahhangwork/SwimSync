import { useState } from "react";
import { landingRoute } from "@/lib/adminNav";
import {
  loadProfileRole,
  signInWithPassword,
  signOut,
} from "../dao/login.repo";

export function useLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(
    e: React.FormEvent,
    push: (href: string) => void
  ) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data, error: authError } = await signInWithPassword(
      email,
      password
    );

    if (authError || !data.session) {
      setError(authError?.message ?? "Login failed.");
      setLoading(false);
      return;
    }

    const { data: profile } = await loadProfileRole(data.session.user.id);

    if (profile?.role !== "tenant_admin" && profile?.role !== "platform_admin") {
      await signOut();
      setError(
        profile?.role === "coach" || profile?.role === "parent"
          ? "This is the admin panel — please use the SwimChapter app instead."
          : "Access denied. Admin accounts only."
      );
      setLoading(false);
      return;
    }

    push(landingRoute(profile?.tenant_id as string | null));
  }

  return {
    email,
    setEmail,
    password,
    setPassword,
    error,
    loading,
    handleLogin,
  };
}
