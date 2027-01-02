import { Bar } from "@/components/ui/Bar";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatMonth, invoicePayments, moneyOrDash } from "../domain/accounting";
import type { Summary } from "../types";

export function Figures({ summary, month }: { summary: Summary; month: string }) {
  const wagesRun = summary.wages_state === "run_payouts";
  const wages = wagesRun ? null : summary.wages;
  const bars = [
    { label: "Invoices", value: summary.revenue_invoiced, tone: "primary", payments: invoicePayments(summary) },
    { label: "Packages sold", value: summary.revenue_packages, tone: "soft", payments: null },
    { label: "Wages", value: wages, tone: "ink", payments: null },
  ] as const;
  const longest = Math.max(0, ...bars.map((b) => Number(b.value ?? 0)));

  return (
    <>
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div data-testid="tile-net">
            <p className="text-body-secondary text-ink-muted">Net in {formatMonth(month)}</p>
            <Figure label="Net" big value={wagesRun ? "—" : moneyOrDash(summary.net)} warning={wagesRun && "Needs coach payouts"} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Figure label="Revenue" testid="tile-revenue" value={moneyOrDash(summary.revenue)} />
            <Figure
              label="Wages"
              testid="tile-wages"
              value={moneyOrDash(wages)}
              warning={wagesRun ? "Run coach payouts to see" : summary.wages_state === "draft" && "Payouts still draft, may change"}
            />
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 text-body">
          {bars.map((b) => (
            <div key={b.label} data-testid="money-bar" className="contents">
              <dt className="text-ink-secondary">{b.label}</dt>
              <dd aria-hidden>
                <Bar value={Number(b.value ?? 0)} max={longest} tone={b.tone} thick solidShare={b.payments?.paidShare} />
              </dd>
              <dd className="text-right tabular-nums text-ink">{moneyOrDash(b.value)}</dd>
              {b.payments && (
                <dd data-testid="invoice-payments" className="col-span-2 col-start-2 flex flex-wrap gap-x-4 gap-y-1 text-body-secondary tabular-nums text-ink-secondary">
                  <Key swatch="bg-primary" label="Paid" amount={b.payments.paid} />
                  <Key swatch="bg-primary/25" label="Outstanding" amount={b.payments.outstanding} />
                  {b.payments.earlierDebt > 0 && <span>{moneyOrDash(b.payments.earlierDebt)} prior-month debit was added</span>}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-4 rounded-card border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider px-4 py-3">
          <h2 className="text-headline font-semibold text-ink">
            Revenue breakdown<InfoTip about="revenue timing" text="Invoices count in the month billed. Packages count in the month paid and appear after that month closes." />
          </h2>
          <Figure label="Outstanding" testid="tile-outstanding" value={moneyOrDash(summary.outstanding)} />
        </div>
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] text-body">
          <Line label="Gross billed" v={moneyOrDash(summary.revenue_gross)} />
          <Line
            label="− Packages applied"
            help="These lessons were paid for by a package. The sale already counts towards revenue."
            v={moneyOrDash(summary.revenue_package_applied)}
          />
          {!!summary.revenue_referral_discount && <Line label="− Referral discounts" v={moneyOrDash(summary.revenue_referral_discount)} />}
          <Line label="− Credit applied" v={moneyOrDash(summary.revenue_credit_applied)} />
          <Line label="− Prior-month debit" v={moneyOrDash(summary.revenue_balance_adjustment)} />
          <Line label="= Invoiced revenue" v={moneyOrDash(summary.revenue_invoiced)} strong />
          <Line label="+ Outside settlements" v={moneyOrDash(summary.revenue_settlements)} />
          <Line label="+ Packages sold (paid this month)" v={moneyOrDash(summary.revenue_packages)} />
          <Line label="− Package refunds (paid out this month)" v={moneyOrDash(summary.revenue_package_refunds)} />
          <Line label="= Revenue" v={moneyOrDash(summary.revenue)} strong />
        </dl>
      </section>
    </>
  );
}

function Key({ swatch, label, amount }: { swatch: string; label: string; amount: number }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${swatch}`} />
      {label} {moneyOrDash(amount)}
    </span>
  );
}

function Figure({ label, value, warning, big, testid }: {
  label: string;
  value: string;
  warning?: string | false;
  big?: boolean;
  testid?: string;
}) {
  return (
    <p data-testid={testid} className="text-body-secondary tabular-nums text-ink-secondary">
      {big ? <span className="mr-2 text-[1.75rem] font-semibold leading-tight text-ink">{value}</span> : `${label} ${value}`}
      {warning && <span className="text-status-warning-text"> {warning}</span>}
    </p>
  );
}

function Line({ label, v, strong, help }: { label: string; v: string; strong?: boolean; help?: string }) {
  const row = `flex min-h-9 items-center border-b border-divider px-4 [&:nth-last-child(-n+2)]:border-b-0 ${strong ? "font-semibold text-ink" : "text-ink-secondary"}`;
  return (
    <>
      <dt className={row}>
        {label}{help && <InfoTip about="packages applied" text={help} />}
      </dt>
      <dd className={`${row} justify-end tabular-nums`}>{v}</dd>
    </>
  );
}
