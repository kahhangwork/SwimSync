import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Meter } from "@/components/ui/Meter";
import { money } from "@/lib/money";
import type { MoneyState } from "../types";
import { CardHead } from "./CardHead";

export function MoneyCard({ state }: { state: MoneyState }) {
  if (state.status === "none") return null;
  return (
    <section data-testid="money-card" className="flex flex-col rounded-card border border-border bg-surface">
      <CardHead title={state.status === "ready" ? `${state.month} money` : "Money collected"} />
      {state.status === "failed" ? (
        <p role="alert" className="p-4 text-body text-status-danger-text">Could not load the money collected. Reload to try again.</p>
      ) : (
        <div className="p-4">
          <p className="text-[1.75rem] font-semibold leading-tight tabular-nums text-ink">{money(state.collected)}</p>
          <p className="mt-1 text-body-secondary tabular-nums text-ink-secondary">
            <Meter value={state.collected} max={state.billed} label={`collected of ${money(state.billed)} billed`} />
          </p>
        </div>
      )}
      <Link
        href="/invoices"
        className="inline-flex items-center gap-1 border-t border-divider px-4 py-2.5 text-body font-medium text-primary hover:underline"
      >
        Monthly invoices <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </section>
  );
}
