import { MetricCard } from "@/components/MetricCard";
import type { MoneyLine, outstandingSummary } from "../domain/invoiceRows";

const cents = new Intl.NumberFormat("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (amount: number) => `S$${cents.format(amount)}`;

export function OutstandingCards({
  summary,
  known,
  search,
  picked,
  onPick,
}: {
  summary: ReturnType<typeof outstandingSummary>;
  known: boolean;
  search: string;
  picked: string;
  onPick: (status: string) => void;
}) {
  const term = search.trim();
  const value = (line: MoneyLine) => (known ? money(line.amount) : "—");
  const note = (line: MoneyLine) => {
    if (!known) return undefined;
    const count = `${line.invoices} ${line.invoices === 1 ? "invoice" : "invoices"}`;
    const matching = term === "" ? "" : ` matching “${term}”`;
    return `${count}${matching}`;
  };
  const tone = (line: MoneyLine, colour: "danger" | "info") => (known && line.amount > 0 ? colour : undefined);

  const press = (status: string) => ({ pressed: picked === status, onClick: () => onPick(picked === status ? "All" : status) });

  return (
    <div data-testid="outstanding-cards" className="mb-5 grid gap-3 sm:grid-cols-3">
      <MetricCard title="Total outstanding" value={value(summary.total)} subtitle={note(summary.total)} {...press("Outstanding")} />
      <MetricCard title="Overdue" value={value(summary.overdue)} subtitle={note(summary.overdue)} tone={tone(summary.overdue, "danger")} {...press("Overdue")} />
      <MetricCard title="Claimed, to check" value={value(summary.claimed)} subtitle={note(summary.claimed)} tone={tone(summary.claimed, "info")} {...press("Claimed")} />
    </div>
  );
}
