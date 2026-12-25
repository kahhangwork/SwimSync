import { useRef, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { closePrivacyNote } from "../dao/family.rpc";

export function usePrivacyNote() {
  const setStep = useAppStore((s) => s.setPrivacyStep);
  const show = useAppStore((s) => s.privacyStep === "note");
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function close() {
    if (busy.current) return;
    busy.current = true;
    const parentId = useAppStore.getState().session?.id;
    setSaving(true);
    setError(null);
    const { error: failure } = await closePrivacyNote();
    busy.current = false;
    setSaving(false);
    if (failure) setError("That could not be saved. Try again.");
    else if (useAppStore.getState().session?.id === parentId) setStep("none");
  }

  return { show, saving, error, close };
}
