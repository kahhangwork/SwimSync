"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { CodeForm } from "@/components/twoStep/CodeForm";
import { PairForm } from "@/components/twoStep/PairForm";
import { Button } from "@/components/ui/Button";
import { useTwoStep } from "./domain/useTwoStep";
import { Frame } from "@/components/twoStep/Frame";

const TITLES = {
  needs_code: "Enter your code",
  needs_setup: "Set up two-step sign-in",
  needs_backup: "Add a backup",
};

export default function TwoStepPage() {
  const router = useRouter();
  const go = useCallback((href: string) => router.replace(href), [router]);
  const { step, problem, check, leave } = useTwoStep(go);

  return (
    <Frame title={step ? TITLES[step] : "Two-step sign-in"}>
      {problem ? (
        <>
          <p role="alert" className="text-body text-status-danger-text">{problem}</p>
          <Button onClick={() => void check()} className="w-full">Try again</Button>
        </>
      ) : step === null ? (
        <p className="text-center text-body text-ink-secondary">Loading…</p>
      ) : step === "needs_code" ? (
        <CodeForm onDone={() => void check()} />
      ) : step === "needs_setup" ? (
        <>
          <p className="text-body text-ink-secondary">
            Admins now enter a code from their phone when they sign in. You need an authenticator app, such as Google
            Authenticator, Microsoft Authenticator or 1Password.
          </p>
          <PairForm key="first" name="Main" onDone={() => void check()} />
        </>
      ) : (
        <>
          <p className="text-body text-ink-secondary">
            Your first authenticator works. Add a second one on a different device, so a lost phone can&apos;t lock you out.
          </p>
          <PairForm key="backup" name="Backup" onDone={() => void check()} />
        </>
      )}
      <Button variant="link" onClick={leave} className="w-full">Sign out</Button>
    </Frame>
  );
}
