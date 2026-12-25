import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { recordAccepted } from "../dao/privacy.rpc";

export function useAcceptPrivacy() {
  const setStep = useAppStore((s) => s.setPrivacyStep);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    if (busy.current) return;
    busy.current = true;
    const parentId = useAppStore.getState().session?.id;
    setSaving(true);
    setError(null);
    const { error: failure } = await recordAccepted();
    busy.current = false;
    setSaving(false);
    if (failure) setError("That could not be saved. Try again.");
    else if (useAppStore.getState().session?.id === parentId) setStep("none");
  }

  return { saving, error, accept };
}
