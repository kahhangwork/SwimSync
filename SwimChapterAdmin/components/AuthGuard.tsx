"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { clearAllDrafts } from "@/lib/settingsDrafts";
import { supabase } from "@/lib/supabase";
import { twoStepHref } from "@/lib/twoStep";
import { forgetSignIn, readTwoStep } from "@/lib/twoStep.auth";

const SIGN_IN_CHANGED = ["TOKEN_REFRESHED", "SIGNED_IN", "PASSWORD_RECOVERY"];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(0);
  const passed = useRef<string | null>(null);

  const check = useCallback(async () => {
    const turn = ++latest.current;
    const { data } = await supabase.auth.getSession();
    if (turn !== latest.current) return;
    if (!data.session) {
      router.replace("/login");
      return;
    }
    const userId = data.session.user.id;
    const place = `${userId} ${pathname}`;
    const { value, error } = await readTwoStep();
    if (turn !== latest.current) return;
    setProblem(error);
    if (error !== null) {
      if (passed.current !== place) setOpenFor(null);
      return;
    }
    passed.current = value === "ok" ? place : null;
    setOpenFor(value === "ok" ? userId : null);
    if (value === "signed_out") {
      await forgetSignIn();
      router.replace("/login");
      return;
    }
    if (value !== "ok") router.replace(twoStepHref(pathname + window.location.search));
  }, [router, pathname]);

  useEffect(() => {
    void check();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearAllDrafts();
        router.replace("/login");
      }
      if (SIGN_IN_CHANGED.includes(event)) setTimeout(() => void check(), 0);
    });

    return () => {
      latest.current += 1;
      subscription.unsubscribe();
    };
  }, [router, check]);

  if (openFor !== null) return <Fragment key={openFor}>{children}</Fragment>;
  if (problem === null) return <div className="p-6 text-ink-muted">Loading…</div>;
  return (
    <div className="space-y-4 p-6">
      <p role="alert" className="text-body text-status-danger-text">{problem}</p>
      <Button onClick={() => void check()}>Try again</Button>
    </div>
  );
}
