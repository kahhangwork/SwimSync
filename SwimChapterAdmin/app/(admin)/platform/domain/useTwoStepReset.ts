import { useRef, useState } from "react";
import { resetTwoStep, tenantAdmins } from "../dao/platform.rpc";
import type { TenantAdminOption } from "../types";

type Target = { tenantId: string; tenantName: string };

export function useTwoStepReset(setMessage: (m: string | null) => void) {
  const [target, setTarget] = useState<Target | null>(null);
  const [admins, setAdmins] = useState<TenantAdminOption[] | null>(null);
  const [choice, setChoice] = useState("");
  const [approvedBy, setApprovedBy] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef<string | null>(null);

  function close() {
    if (saving) return;
    opened.current = null;
    setTarget(null);
  }

  async function open(next: Target) {
    opened.current = next.tenantId;
    setTarget(next);
    setAdmins(null);
    setChoice("");
    setApprovedBy("");
    setError(null);
    const { data, error: unread } = await tenantAdmins(next.tenantId);
    if (opened.current !== next.tenantId) return;
    if (unread) setError(unread.message);
    else setAdmins(data ?? []);
  }

  async function confirm() {
    const person = admins?.find((a) => a.profile_id === choice);
    if (!person || !approvedBy.trim() || saving) return;
    setSaving(true);
    setError(null);
    const { error: refused } = await resetTwoStep(person.profile_id, approvedBy.trim());
    setSaving(false);
    if (refused) {
      setError(refused.message);
      return;
    }
    setMessage(`Two-step sign-in was reset for ${person.email}. They're signed out everywhere.`);
    setTarget(null);
  }

  return { target, admins, choice, setChoice, approvedBy, setApprovedBy, saving, error, open, close, confirm };
}
