import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { pageAfter, type TwoStepAnswer } from "@/lib/twoStep";
import { forgetSignIn, readTwoStep } from "@/lib/twoStep.auth";
import { hasSession, signOut } from "../dao/twoStep.repo";
import { clearAllDrafts } from "@/lib/settingsDrafts";

export function useTwoStep(go: (href: string) => void) {
  const [step, setStep] = useState<Exclude<TwoStepAnswer, "ok" | "signed_out"> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const check = useGuardedLoad(async (isStale) => {
    setProblem(null);
    const signedIn = await hasSession();
    if (isStale()) return;
    if (!signedIn) {
      go("/login");
      return;
    }
    const { value, error } = await readTwoStep();
    if (isStale()) return;
    if (error !== null) setProblem(error);
    else if (value === "ok") go(pageAfter(window.location.search));
    else if (value !== "signed_out") setStep(value);
    else {
      await forgetSignIn();
      go("/login");
    }
  });

  useEffect(() => void check(), [check]);

  async function leave() {
    const { error } = await signOut();
    if (error) {
      setProblem("You're still signed in. Check your connection, then sign out again.");
      return;
    }
    clearAllDrafts();
    go("/login");
  }

  return { step, problem, check, leave };
}
