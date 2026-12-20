"use client";

import { InfoTip } from "./ui/InfoTip";
import { X } from "lucide-react";

interface Props {
  help?: { about: string; text: string };
  title: string;
  open: boolean;
  onClose: () => void;
  dismissDisabled?: boolean;
  children: React.ReactNode;
  size?: "md" | "lg";
}

export function Modal({ title, help, open, onClose, dismissDisabled = false, children, size = "md" }: Props) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={dismissDisabled ? undefined : onClose}
      />
      <div
        className={`relative z-10 flex w-full max-h-[90vh] flex-col rounded-card border border-border bg-surface shadow-float ${
          size === "lg" ? "max-w-2xl" : "max-w-md"
        }`}
      >
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="flex items-center">
            <h2 className="text-headline font-semibold text-ink">{title}</h2>
            {help && <InfoTip {...help} />}
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            disabled={dismissDisabled}
            onClick={onClose}
            className="rounded-control p-1.5 text-ink-muted hover:bg-selected hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 pb-6">{children}</div>
      </div>
    </div>
  );
}
