import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { dismissStudentClaim } from "../dao/family.rpc";

export function useClaims(reload: () => Promise<unknown>) {
  const showToast = useAppStore((s) => s.showToast);
  const [saving, setSaving] = useState(false);

  async function dismiss(id: string) {
    if (saving) return;
    setSaving(true);
    const { error } = await dismissStudentClaim(id);
    if (error) showToast("That message could not be closed. Try again.", "error");
    else await reload();
    setSaving(false);
  }

  return { dismiss };
}
