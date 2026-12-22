"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";

function destination(event: MouseEvent): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link?.href || link.target === "_blank" || link.hasAttribute("download")) return null;
  const to = new URL(link.href);
  if (to.origin !== location.origin || to.pathname === location.pathname) return null;
  return to.pathname + to.search + to.hash;
}

export function LeaveGuard({
  dirty,
  saving,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
}) {
  const router = useRouter();
  const [to, setTo] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return setTo(null);
    const stop = (event: MouseEvent) => {
      const href = destination(event);
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      setTo(href);
    };
    document.addEventListener("click", stop, true);
    return () => document.removeEventListener("click", stop, true);
  }, [dirty]);

  async function saveAndGo(href: string) {
    const saved = await onSave();
    setTo(null);
    if (saved) router.push(href);
  }

  return (
    <Modal title="Save your changes?" open={to !== null} onClose={() => setTo(null)} dismissDisabled={saving}>
      <p className="mb-4 text-body text-ink-secondary">You changed settings on this page and haven&apos;t saved them.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={saving} onClick={() => setTo(null)}>Stay</Button>
        <Button
          variant="outline"
          disabled={saving}
          onClick={() => {
            onDiscard();
            router.push(to!);
          }}
        >
          Discard
        </Button>
        <Button disabled={saving} onClick={() => saveAndGo(to!)}>{saving ? "Saving…" : "Save"}</Button>
      </div>
    </Modal>
  );
}
