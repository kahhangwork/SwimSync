"use client";


import { useEffect, useMemo, useState } from "react";
import { formatSgStamp } from "@/lib/lessonDates";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { checkSgPhone } from "@/lib/sgPhone";

const DMY: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

export interface WaQueueRow {
  id: string;
  parentName: string;
  subtitle?: string | null;
  meta?: string | null;
  waNumber: string | null;
  rawPhone?: string | null;
  openedStamp?: string | null;
  priority?: number;
}

export function WhatsAppQueue({
  open,
  onClose,
  title,
  intro,
  rows,
  onOpenChat,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  intro: React.ReactNode;
  rows: WaQueueRow[];
  onOpenChat: (id: string) => void;
}) {
  const ordered = useMemo(
    () =>
      [...rows].sort((a, b) => {
        const pr = (b.priority ?? 0) - (a.priority ?? 0);
        if (pr !== 0) return pr;
        const as = a.openedStamp ?? null;
        const bs = b.openedStamp ?? null;
        if (as === null && bs !== null) return -1;
        if (as !== null && bs === null) return 1;
        return (as ?? "").localeCompare(bs ?? "");
      }),
    [rows]
  );
  const reachable = ordered.filter((r) => r.waNumber !== null);
  const unreachable = ordered.filter((r) => r.waNumber === null);

  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setOpenedIds(new Set());
  }, [open]);
  const next = reachable.find((r) => !openedIds.has(r.id));

  function openNext() {
    if (!next) return;
    onOpenChat(next.id);
    setOpenedIds((prev) => new Set(prev).add(next.id));
  }

  return (
    <Modal title={title} open={open} onClose={onClose}>
      <p className="text-label text-ink-muted mb-3">{intro}</p>

      <div className="mb-3 text-body font-medium text-ink-secondary">
        {openedIds.size} of {reachable.length} chats opened this round
      </div>

      <div className="max-h-64 overflow-y-auto divide-y divide-divider mb-4">
        {reachable.map((r) => (
          <div key={r.id} className="flex items-center justify-between py-2 gap-2">
            <div className="min-w-0">
              <div className="text-body text-ink truncate">
                {r.parentName}
                {r.subtitle ? (
                  <span className="text-ink-muted"> · {r.subtitle}</span>
                ) : null}
              </div>
              <div className="text-label text-ink-muted">
                {r.meta}
                {r.openedStamp &&
                  ` · chat opened ${formatSgStamp(r.openedStamp, DMY)}`}
              </div>
            </div>
            {openedIds.has(r.id) ? (
              <span className="text-label text-status-success-text shrink-0">opened</span>
            ) : next?.id === r.id ? (
              <span className="text-label text-primary shrink-0">next</span>
            ) : null}
          </div>
        ))}
        {unreachable.length > 0 && (
          <div className="pt-2">
            <div className="text-label font-semibold text-status-warning-text mb-1">
              Skipped — no usable phone number
            </div>
            {unreachable.map((r) => (
              <div key={r.id} className="text-label text-ink-muted py-0.5">
                {r.parentName}
                {r.subtitle ? ` · ${r.subtitle}` : ""}
                {r.rawPhone
                  ? ` — "${r.rawPhone}"${
                      checkSgPhone(r.rawPhone).message
                        ? ` (${checkSgPhone(r.rawPhone).message})`
                        : ""
                    }`
                  : " — no phone on file"}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
        <Button variant="primary" disabled={!next} onClick={openNext}>
          <MessageCircle className="h-4 w-4" />
          {next ? `Open next chat — ${next.parentName}` : "All chats opened"}
        </Button>
      </div>
    </Modal>
  );
}
