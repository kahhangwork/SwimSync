"use client";

import { useId } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { useAnchoredPanel } from "./useAnchoredPanel";

export function InfoTip({ about, text }: { about: string; text: string }) {
  const p = useAnchoredPanel("left", true);
  const id = useId();
  return (
    <span className="ml-1 inline-flex align-middle" onClick={e => e.stopPropagation()}>
      <button
        ref={p.trigger}
        type="button"
        aria-label={`About ${about}`}
        aria-expanded={p.open}
        aria-controls={p.open ? id : undefined}
        aria-describedby={p.open ? id : undefined}
        onMouseDown={e => { e.preventDefault(); e.stopPropagation(); }}
        onClick={p.toggle}
        onBlur={p.close}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); }}
        className="inline-flex size-6 items-center justify-center rounded-control text-primary hover:bg-selected focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:size-[44px]"
      >
        <Info aria-hidden className="size-4" />
      </button>
      {p.pos && createPortal(
        <div
          className="fixed inset-0 z-[100]"
          data-testid="help-backdrop"
          onMouseDown={e => { if (e.target === e.currentTarget) e.preventDefault(); e.stopPropagation(); }}
          onClick={e => { if (e.target === e.currentTarget) p.close(); }}
        >
          <div
            role="status"
            ref={p.panel}
            id={id}
            style={p.pos}
            className="fixed max-h-[min(20rem,calc(100dvh-1rem))] w-max max-w-[min(24rem,calc(100vw-1rem))] overflow-y-auto break-words rounded-card border border-border bg-surface px-3 py-2 text-left text-body font-normal text-ink-secondary shadow-float"
          >
            {text}
          </div>
        </div>,
        p.trigger.current?.closest('[role="dialog"]') ?? document.body
      )}
    </span>
  );
}
