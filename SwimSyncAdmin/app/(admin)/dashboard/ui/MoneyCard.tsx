import { Bar } from "@/components/ui/Bar";
import { money } from "@/lib/money";
import type { MoneyState } from "../types";
import { CardHead } from "./CardHead";

export function MoneyCard({ state }: { state: MoneyState }) {
  if (state.status === "none") return null;
  return (
    <section data-testid="money-card" className="rounded-card border border-border bg-surface">
      <CardHead
        title={state.status === "ready" ? `${state.month} money` : "Money collected"}
        link={{ href: "/invoices", label: "Monthly invoices" }}
      />
      {state.status === "failed" ? (
        <p role="alert" className="p-4 text-body text-status-danger-text">Could not load the money collected. Reload to try again.</p>
      ) : (
        <div className="p-4 text-body-secondary tabular-nums text-ink-secondary">
          <p className="text-[1.75rem] font-semibold leading-tight text-ink">{money(state.collected)}</p>
          <p className="mb-2.5 mt-1">collected of {money(state.billed)} billed</p>
          <Bar value={state.collected} max={state.billed} />
          {state.toCome && (
            <p className="mt-2.5">
              {money(state.toCome.amount)} still to come from {state.toCome.families} {state.toCome.families === 1 ? "family" : "families"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
