"use client";

import { CodeField } from "./CodeField";
import { useCode } from "./useCode";
import { Button } from "@/components/ui/Button";
import { enterCode } from "@/lib/twoStep.auth";

export function CodeForm({ onDone }: { onDone: () => void }) {
  const { code, setCode, error, checking, submit } = useCode(enterCode, onDone);
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-body text-ink-secondary">
        Open your authenticator app and enter the code for this account. Your backup works too.
      </p>
      <CodeField value={code} onChange={setCode} />
      {error && <p role="alert" className="text-body text-status-danger-text">{error}</p>}
      <Button type="submit" disabled={checking} className="w-full">{checking ? "Checking…" : "Continue"}</Button>
      <p className="text-body-secondary text-ink-secondary">
        Lost your phone and your backup? Contact us. We&apos;ll check it&apos;s really you before resetting this.
      </p>
    </form>
  );
}
