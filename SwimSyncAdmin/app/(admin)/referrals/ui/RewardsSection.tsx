import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp, toSgDate } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { displayStatus, stampOrder } from "../domain/referralRows";
import type { Reward } from "../types";

const matchesDate = (iso: string, term: string) =>
  toSgDate(iso).includes(term) || formatSgStamp(iso, DMY).includes(term);

type Column = "beneficiary" | "kind" | "status" | "earned_at" | "expires_at";
type Row = Reward & { label: string };
const identity = (r: Row) => r.id;
const kind = (r: Row) => r.kind === "referee_first" ? "Friend's first" : r.kind === "referrer" ? "Referrer" : "Manual";
const columns: LocalColumn<Row, Column>[] = [
  { key: "beneficiary", label: "Beneficiary", text: r => r.beneficiary, value: r => r.beneficiaryId },
  { key: "kind", label: "Kind", text: kind },
  { key: "status", label: "Status", text: r => r.label },
  { key: "earned_at", label: "Earned", text: r => formatSgStamp(r.earned_at, DMY),
    search: (r, term) => matchesDate(r.earned_at, term), sort: r => stampOrder(r.earned_at) },
  { key: "expires_at", label: "Expires", text: r => r.expires_at ? formatSgStamp(r.expires_at, DMY) : "never",
    search: (r, term) => r.expires_at ? matchesDate(r.expires_at, term) : "never".includes(term),
    sort: r => r.expires_at && stampOrder(r.expires_at) },
];

export function RewardsSection({
  rewards,
  busy,
  onVoid,
  onGrant,
}: {
  rewards: Reward[];
  busy: boolean;
  onVoid: (id: string) => void;
  onGrant: () => void;
}) {
  const rows = rewards.map(r => {
    const st = displayStatus(r);
    return { ...r, label: st[0].toUpperCase() + st.slice(1) };
  });
  const table = useLocalTable(rows, columns, identity, { key: "earned_at", dir: "desc" });
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-headline font-semibold text-ink">Rewards</h2>
        <Button variant="outline" onClick={onGrant}>Grant a reward</Button>
      </div>
      {rewards.length === 0 ? (
        <p className="text-body text-ink-muted">No rewards yet.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              aria-label="Search rewards"
              placeholder="Search rewards…"
              value={table.search}
              onChange={e => table.onSearch(e.target.value)}
              className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <TableFilters {...table.filterProps} />
          </div>
          <Table>
            <Thead>
              {columns.map(column => (
                <Th key={column.key} sort={table.sort} sortKey={column.key}>{column.label}</Th>
              ))}
              <Th>{""}</Th>
            </Thead>
            <Tbody>
              {!table.total && <Tr><Td colSpan={6} className="text-ink-muted">No matching rewards.</Td></Tr>}
              {table.visible.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium text-ink">{r.beneficiary}</Td>
                  <Td>{kind(r)}</Td>
                  <Td>
                    <StatusBadge status={r.label} />
                    {r.onInvoice && <span className="ml-2">{r.onInvoice}</span>}
                  </Td>
                  <Td>{formatSgStamp(r.earned_at, DMY)}</Td>
                  <Td>{r.expires_at ? formatSgStamp(r.expires_at, DMY) : "never"}</Td>
                  <Td>
                    {(r.status === "available" || r.status === "reserved") && (
                      <Button variant="danger" size="sm" onClick={() => onVoid(r.id)} disabled={busy}>
                        Void
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
          <TablePager {...table.pager} />
        </>
      )}
    </section>
  );
}
