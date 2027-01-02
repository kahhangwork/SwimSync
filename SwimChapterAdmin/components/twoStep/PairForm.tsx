"use client";

import { useState } from "react";
import { CodeField } from "./CodeField";
import { useCode } from "./useCode";
import { Button } from "@/components/ui/Button";
import { QR_GONE, type Pairing } from "@/lib/twoStep";
import { finishPairing, startPairing } from "@/lib/twoStep.auth";

export function PairForm({ name, onDone }: { name: string; onDone: () => void }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function finish(typed: string) {
    if (!pairing) return QR_GONE;
    const refused = await finishPairing(pairing.id, typed);
    if (refused === QR_GONE) {
      setPairing(null);
      setProblem(refused);
    }
    return refused;
  }

  const { code, setCode, error, checking, submit } = useCode(
    finish,
    onDone
  );

  async function start() {
    setProblem(null);
    setStarting(true);
    const made = await startPairing(name);
    setStarting(false);
    if (made.error !== null) setProblem(made.error);
    else setPairing(made.value);
  }

  if (!pairing) {
    return (
      <div className="space-y-4">
        {problem && <p role="alert" className="text-body text-status-danger-text">{problem}</p>}
        <Button onClick={start} disabled={starting} className="w-full">
          {starting ? "Getting your QR code…" : "Show QR code"}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-body text-ink-secondary">Scan this with your authenticator app.</p>
      <img src={pairing.picture} alt="QR code for your authenticator app" className="mx-auto h-60 w-60 bg-white p-2" />
      <div className="text-body-secondary text-ink-secondary">
        <p>Can&apos;t scan it? Type this key into the app:</p>
        <p data-testid="pairing-key" className="mt-1 break-all font-mono text-body text-ink">{pairing.key}</p>
      </div>
      <CodeField value={code} onChange={setCode} />
      {error && <p role="alert" className="text-body text-status-danger-text">{error}</p>}
      <Button type="submit" disabled={checking} className="w-full">{checking ? "Checking…" : "Finish"}</Button>
    </form>
  );
}
