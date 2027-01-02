import { useState } from "react";

export function useCode(send: (code: string) => Promise<string | null>, onDone: () => void) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (checking) return;
    setError(null);
    if (code.length !== 6) {
      setError("Enter all 6 digits.");
      return;
    }
    setChecking(true);
    const refused = await send(code);
    setChecking(false);
    setCode("");
    if (refused !== null) setError(refused);
    else onDone();
  }

  return { code, setCode, error, checking, submit };
}
