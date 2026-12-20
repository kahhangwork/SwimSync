"use client";

import { InfoTip } from "@/components/ui/InfoTip";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/Button";
import { SectionHeading } from "@/components/ui/SectionHeading";

export type GenerateBlockedReason = { monthLabel: string; count: number; onReview: () => void };

export function GenerationPanel({
  genMonth,
  setGenMonth,
  latestBillableMonth,
  generating,
  onGenerate,
  genResult,
  blockedReason = null,
}: {
  genMonth: string;
  setGenMonth: (s: string) => void;
  latestBillableMonth: string;
  generating: boolean;
  onGenerate: () => void;
  genResult: string | null;
  blockedReason?: GenerateBlockedReason | null;
}) {
  return (
    <div className="mb-5 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center">
        <SectionHeading>Generate invoices</SectionHeading>
        <InfoTip about="manual billing" text="The month must have ended and required attendance must be marked. Each parent gets one invoice for all their children. Manual billing works even with automatic billing off and leaves the schedule unchanged." />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-label font-medium text-ink-muted mb-1">
            Billing month
          </label>
          <input
            type="month"
            value={genMonth}
            max={latestBillableMonth}
            onChange={(e) => setGenMonth(e.target.value)}
            className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary"
          />
        </div>
        <Button onClick={onGenerate} disabled={generating}>
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
          {generating ? "Generating…" : "Generate Invoices"}
        </Button>
        {blockedReason && (
          <p data-testid="generate-blocked-reason" className="self-center text-body text-status-danger-text">
            Last run for {blockedReason.monthLabel} refused ·{" "}
            {blockedReason.count} lesson{blockedReason.count === 1 ? "" : "s"} unmarked{" "}
            <button
              type="button"
              onClick={blockedReason.onReview}
              className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
            >
              → Review
            </button>
          </p>
        )}
      </div>

      {genResult && (
        <p
          className={`mt-2 text-body font-medium ${
            genResult.startsWith("Error") ? "text-status-danger-text" : "text-status-success-text"
          }`}
        >
          {genResult}
        </p>
      )}
    </div>
  );
}
