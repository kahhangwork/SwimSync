"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { clearAllDrafts } from "@/lib/settingsDrafts";
import { supabase } from "@/lib/supabase";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace("/login");
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearAllDrafts();
        router.replace("/login");
      }
    });

    return () => subscription.unsubscribe();
  }, [router]);

  return <>{children}</>;
}
