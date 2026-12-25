import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { ConfirmModal } from "@/components/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { Tag } from "@/components/ui/Tag";
import { money } from "../domain/wageRows";
import { monthLabel } from "@/lib/billingMonths";
import type { PayoutRow } from "../types";
import { PayoutBreakdown } from "./PayoutBreakdown";

type Column = "coach_name" | "lessons" | "gross_amount" | "status";
type Row = PayoutRow & { label: string };
const identity = (row: Row) => row.id;
const correction = (amount: number) => `${amount > 0 ? "+" : ""}${money(amount)} correction`;
const columns: LocalColumn<Row, Column>[] = [
  { key: "coach_name", label: "Coach", text: p => p.label, value: p => p.coach_id, sort: p => p.coach_name },
  { key: "lessons", label: "Lessons", text: p => String(p.summary.lessons), sort: p => p.summary.lessons,
    search: (p, term) => String(p.summary.lessons).includes(term) ||
      (p.summary.adjustmentTotal !== 0 && correction(p.summary.adjustmentTotal).toLowerCase().includes(term)) },
  { key: "gross_amount", label: "Amount", text: p => money(p.gross_amount), sort: p => p.gross_amount,
    search: (p, term) => [money(p.gross_amount), money(p.gross_amount).replace(/,/g, "")].some(t => t.toLowerCase().includes(term)) },
  { key: "status", label: "Status", text: p => p.status === "paid" ? "Paid" : "Draft" },
];

type Props = {
  period: string;
  setPeriod: (p: string) => void;
  handleRun: () => void;
  busy: boolean;
  message: string | null;
  loadError: string | null;
  loadingPayouts: boolean;
  payouts: PayoutRow[];
  retry: () => void;
  expanded: string | null;
  setExpanded: (id: string | null) => void;
  handleMarkPaid: (id: string) => void;
};

export function PayrollCard(props: Props) {
  const { period, setPeriod, handleRun, busy, message, loadError, loadingPayouts, payouts } = props;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-4">
      <Toolbar className="contents">
        <label className="flex items-center gap-2 text-body text-ink-secondary">
          Month
          <input
            type="month"
            disabled={busy}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body text-ink"
          />
        </label>
        {period && !loadingPayouts && loadError === null && payouts.length > 0 && (
          <p data-testid="payroll-total" className="text-body text-ink-secondary">
            <span className="font-semibold tabular-nums text-ink">{money(payouts.reduce((sum, p) => sum + Math.round(p.gross_amount * 100), 0) / 100)}</span> in total
          </p>
        )}
      </Toolbar>
      <Button className="order-1 ml-auto" onClick={handleRun} disabled={busy || loadingPayouts || !period}>
        {busy ? "Working…" : "Calculate payroll"}
      </Button>

      {message && (
        <div className="order-2 w-full rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
          {message}
        </div>
      )}

      <MonthlyPayouts key={period} {...props} />
    </div>
  );
}

function MonthlyPayouts({ period, busy, loadError, loadingPayouts, payouts, retry, expanded, setExpanded, handleMarkPaid }: Props) {
  const rows = useMemo(() => {
    if (!period || loadingPayouts || loadError !== null) return [];
    const counts = new Map<string, number>();
    for (const p of payouts) counts.set(p.coach_name, (counts.get(p.coach_name) ?? 0) + 1);
    return payouts.map(p => ({ ...p, label: counts.get(p.coach_name) === 1 ? p.coach_name : `${p.coach_name} · ${p.coach_id}` }));
  }, [period, loadingPayouts, loadError, payouts]);
  const table = useLocalTable(rows, columns, identity, { key: "coach_name", dir: "asc" });
  const { sort: payoutSort, visible: visiblePayouts } = table;
  const [askingId, setAskingId] = useState<string | null>(null);
  const paying = rows.find(p => p.id === askingId && p.status === "draft" && p.grossOk);
  return (
    <>
      {!period ? (
        <p className="order-2 w-full py-6 text-center text-body text-ink-muted">Choose a month to view payouts.</p>
      ) : loadError !== null && !loadingPayouts ? (
        <div role="alert" className="order-2 w-full rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {loadError || "Could not load payouts."} <Button variant="ghost" disabled={busy} onClick={retry}>Retry</Button>
        </div>
      ) : loadingPayouts ? (
        <p className="order-2 w-full py-6 text-center text-body text-ink-muted">
          Loading payouts…
        </p>
      ) : payouts.length === 0 ? (
        <div className="order-2 w-full"><EmptyState title="No payouts for this month yet." /></div>
      ) : (
        <>
          <Toolbar className="contents">
            <SearchBox label="Search payouts" value={table.search} onChange={table.onSearch} />
            <TableFilters {...table.filterProps} />
          </Toolbar>
          <div className="order-2 w-full">
          <Table>
            <Thead>
              <Th sort={payoutSort} sortKey="coach_name">Coach</Th>
              <Th sort={payoutSort} sortKey="lessons" firstDir="desc">Lessons</Th>
              <Th sort={payoutSort} sortKey="gross_amount" firstDir="desc" className="text-right">Amount</Th>
              <Th sort={payoutSort} sortKey="status">Status</Th>
              <Th>Actions</Th>
            </Thead>
            <Tbody>
              {!visiblePayouts.length && (
                <Tr><Td colSpan={5} className="text-ink-muted">No matching payouts.</Td></Tr>
              )}
              {visiblePayouts.map((p) => (
                <Fragment key={p.id}>
                  <Tr>
                    <Td>
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded(expanded === p.id ? null : p.id)
                        }
                        aria-expanded={expanded === p.id}
                        className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-primary"
                      >
                        {expanded === p.id ? (
                          <ChevronDown className="h-4 w-4 text-ink-muted" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-ink-muted" />
                        )}
                        <Person name={p.label} />
                      </button>
                    </Td>
                    <Td>
                      {p.summary.lessons}
                      {p.summary.adjustmentTotal !== 0 && (
                        <Tag tone="info" className="ml-1.5">
                          {correction(p.summary.adjustmentTotal)}
                        </Tag>
                      )}
                    </Td>
                    <Td className="text-right tabular-nums text-ink">
                      {money(p.gross_amount)}
                      {!p.grossOk && (
                        <Tag
                          tone="danger"
                          className="ml-1.5"
                          title={`The lessons below add up to ${money(p.summary.itemTotal)}. A draft payout rebuilds completely on every run, so re-running payroll for this month is the fix.`}
                        >
                          re-run payroll
                        </Tag>
                      )}
                    </Td>
                    <Td>
                      <Tag tone={p.status === "paid" ? "success" : "warning"}>
                        {p.status === "paid" ? "Paid" : "Draft"}
                      </Tag>
                    </Td>
                    <Td>
                      {p.status === "draft" ? (
                        <Button size="sm" variant="outline" onClick={() => setAskingId(p.id)} disabled={busy || !p.grossOk}>
                          Mark paid
                        </Button>
                      ) : (
                        "Frozen"
                      )}
                    </Td>
                  </Tr>

                  {expanded === p.id && (
                    <Tr>
                      <Td colSpan={5} className="bg-ground">
                        <PayoutBreakdown p={p} />
                      </Td>
                    </Tr>
                  )}
                </Fragment>
              ))}
            </Tbody>
          </Table>
          <TablePager {...table.pager} />
          </div>
          <ConfirmModal
            open={paying !== undefined}
            title="Mark this pay as paid?"
            no="Not yet"
            yes="Yes, it's paid"
            onNo={() => setAskingId(null)}
            onYes={() => {
              setAskingId(null);
              if (paying) handleMarkPaid(paying.id);
            }}
          >
            <p>
              You sent <strong className="text-ink">{paying?.label}</strong> <strong className="text-ink">{money(paying?.gross_amount ?? 0)}</strong> for {monthLabel(period)}.
            </p>
            <p>You can&rsquo;t undo this. A later correction goes on a later month&rsquo;s pay.</p>
          </ConfirmModal>
        </>
      )}
    </>
  );
}
