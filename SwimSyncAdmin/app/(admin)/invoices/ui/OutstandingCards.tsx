import { MetricCard } from "@/components/MetricCard";
import { ROW_LIMIT } from "../constants";
import type { MoneyLine, outstandingSummary } from "../domain/invoiceRows";

const cents = new Intl.NumberFormat("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (amount: number) => `S$${cents.format(amount)}`;

export function OutstandingCards({
  summary,
  known,
  search,
  capped,
}: {
  summary: ReturnType<typeof outstandingSummary>;
  known: boolean;
  search: string;
  capped: boolean;
}) {
  const term = search.trim();
  const value = (line: MoneyLine) => (known ? money(line.amount) : "—");
  const note = (line: MoneyLine) => {
    if (!known) return undefined;
    const count = `${line.invoices} ${line.invoices === 1 ? "invoice" : "invoices"}`;
    const matching = term === "" ? "" : ` matching “${term}”`;
    return `${count}${matching}${capped ? ` in the latest ${ROW_LIMIT}` : ""}`;
  };
  const tone = (line: MoneyLine, colour: "danger" | "info") => (known && line.amount > 0 ? colour : undefined);

  return (
    <div data-testid="outstanding-cards" className="mb-5 grid gap-3 sm:grid-cols-3">
      <MetricCard title="Total outstanding" value={value(summary.total)} subtitle={note(summary.total)} />
      <MetricCard title="Overdue" value={value(summary.overdue)} subtitle={note(summary.overdue)} tone={tone(summary.overdue, "danger")} />
      <MetricCard title="Claimed, to check" value={value(summary.claimed)} subtitle={note(summary.claimed)} tone={tone(summary.claimed, "info")} />
    </div>
  );
}
