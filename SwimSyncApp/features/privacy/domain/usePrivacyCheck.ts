import { useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { fetchPrivacyStep } from "../dao/privacy.rpc";

export function usePrivacyCheck() {
  const parentId = useAppStore((s) => s.session?.id);
  const step = useAppStore((s) => s.privacyStep);
  const setStep = useAppStore((s) => s.setPrivacyStep);

  useEffect(() => {
    if (!parentId) return;
    let current = true;
    fetchPrivacyStep().then(
      ({ data, error }) => {
        if (current && !error) setStep(data === "must_accept" || data === "note" ? data : "none");
      },
      () => undefined
    );
    return () => {
      current = false;
      setStep("none");
    };
  }, [parentId, setStep]);

  return step;
}
