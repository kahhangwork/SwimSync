import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/Button";
import { Button as LinkButton } from "@/components/ui/Button";
import { InfoTip } from "@/components/ui/InfoTip";
import { Meter } from "@/components/ui/Meter";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Tag } from "@/components/ui/Tag";
import { dayMonthLabel } from "@/lib/invoiceTag";
import { longMonth, opensOn } from "../domain/closeMonth";
import { formatBillingMonth } from "../domain/invoiceRows";
import type { useCloseMonth } from "../domain/useCloseMonth";

export type GenerateBlockedReason = { monthLabel: string; count: number; onReview: () => void };

type Props = {
  close: ReturnType<typeof useCloseMonth>;
  latestBillableMonth: string;
  generating: boolean;
  onGenerate: () => void;
  genResult: string | null;
  blockedReason?: GenerateBlockedReason | null;
  children?: React.ReactNode;
};

const LINK = "inline-flex h-[1.875rem] items-center rounded-control border border-border-strong bg-surface px-3 text-body font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const plural = (n: number) => `${n} lesson${n === 1 ? "" : "s"}`;

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 p-4 text-body text-ink-secondary">
      <h3 className="font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

function MarkStep({ close, blockedReason, generating }: Pick<Props, "close" | "blockedReason" | "generating">) {
  const { marking, ended, row } = close;
  if (blockedReason) {
    return (
      <>
        <p data-testid="generate-blocked-reason" className="text-status-danger-text">
          Last run for {blockedReason.monthLabel} refused · {plural(blockedReason.count)} unmarked
        </p>
        <Button size="sm" variant="outline" disabled={generating} onClick={blockedReason.onReview}>Review</Button>
      </>
    );
  }
  if (row?.state === "closed") return <p>This month is closed.</p>;
  if (marking === "hidden") return <p>Your role can&rsquo;t see lessons.</p>;
  if (marking === "loading") return <p>Counting the lessons…</p>;
  if (marking === "failed") return <p role="alert" className="text-status-warning-text">Could not count the lessons. Generate still checks them.</p>;
  if (marking === "too-old") return <p>Lessons this old can no longer be marked.</p>;
  if (marking.total === 0) return <p>No lessons to mark{ended ? "" : " yet"}</p>;
  const left = marking.total - marking.marked;
  return (
    <>
      <p className="tabular-nums text-ink"><Meter value={marking.marked} max={marking.total} /></p>
      {left > 0
        ? <Link href="/lessons?mode=needs" className={LINK}>Mark the last {left}</Link>
        : <Tag tone="success">{ended ? "All marked" : "Done so far"}</Tag>}
    </>
  );
}

export function CloseMonthCard({ close, latestBillableMonth, generating, onGenerate, genResult, blockedReason, children }: Props) {
  const { month, ended, row, due, backTo } = close;
  const closed = row?.state === "closed";
  return (
    <section data-testid="close-month" className="mb-5 rounded-card border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-divider px-4 py-3">
        <div className="flex items-center">
          <SectionHeading>Close {longMonth(month)}</SectionHeading>
          <InfoTip about="closing a month" text="The month must have ended and every lesson must be marked. Each parent gets one invoice for all their children. You bill a month by pressing Generate." />
        </div>
        <p className="ml-auto text-body text-ink-secondary">{close.status}</p>
      </div>
      <div className="grid divide-y divide-divider border-b border-divider min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] min-[1000px]:divide-x min-[1000px]:divide-y-0">
        <Step title="Mark every lesson"><MarkStep close={close} blockedReason={blockedReason} generating={generating} /></Step>
        <Step title="Generate invoices">
          {!ended && <p>From {dayMonthLabel(opensOn(month))}, once every lesson is marked</p>}
          {ended && <p>{closed ? "Already billed and closed." : "Press Generate when every lesson is marked."}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {(ended || backTo) && (
              <input
                type="month"
                aria-label="Month to bill"
                value={month}
                max={latestBillableMonth}
                disabled={close.locked}
                onChange={(e) => close.pick(e.target.value)}
                className="h-[1.875rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
            )}
            <Button size="sm" onClick={onGenerate} disabled={close.disabled}>
              {generating && <RefreshCw className="h-4 w-4 animate-spin" />}
              {generating ? "Generating…" : `Generate invoices for ${formatBillingMonth(month)}`}
            </Button>
            {!ended && !backTo && <LinkButton variant="link" size="row" disabled={close.locked} onClick={() => close.pick(latestBillableMonth)}>Bill an earlier month</LinkButton>}
            {backTo && <LinkButton variant="link" size="row" disabled={close.locked} onClick={close.back}>Back to {longMonth(backTo)}</LinkButton>}
          </div>
        </Step>
        <Step title="Collect payment">
          <p>{closed ? "Send reminders from the list below." : due ?? "Each invoice shows its due date below."}</p>
        </Step>
      </div>
      {genResult && (
        <p role="status" className={`border-b border-divider px-4 py-3 text-body font-medium ${genResult.startsWith("Error") ? "text-status-danger-text" : "text-status-success-text"}`}>
          {genResult}
        </p>
      )}
      <fieldset disabled={generating} className="min-w-0">{children}</fieldset>
    </section>
  );
}
