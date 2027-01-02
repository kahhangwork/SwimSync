import { useState } from "react";

export type NotReceivedTarget = { id: string; parent_name: string; amount: number; paid_claimed_at: string };

type Reply = { error: { message: string; code?: string } | null };

const UNREACHABLE = "Could not reach the server. Go back to see whether this was saved.";

export function useNotReceived(
  save: (id: string, claimedAt: string) => PromiseLike<Reply>,
  reload: () => void,
) {
  const [target, setTarget] = useState<NotReceivedTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function open(next: NotReceivedTarget) {
    setError(null);
    setSaved(false);
    setTarget(next);
  }

  function close() {
    if (saving) return;
    if (error) reload();
    setTarget(null);
    setError(null);
  }

  async function confirm() {
    if (!target || saving || error) return;
    setSaving(true);
    let failure: string | null = null;
    try {
      const reply = await save(target.id, target.paid_claimed_at);
      if (reply.error) failure = reply.error.code ? `Not saved: ${reply.error.message}.` : UNREACHABLE;
    } catch {
      failure = UNREACHABLE;
    }
    setSaving(false);
    if (failure) {
      setError(failure);
      return;
    }
    setTarget(null);
    setSaved(true);
    reload();
  }

  return { target, saving, error, saved, open, close, confirm };
}

export type NotReceivedState = ReturnType<typeof useNotReceived>;
