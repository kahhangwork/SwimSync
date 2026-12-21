import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { ListCount } from "@/components/ListCount";
import type { PageCount } from "@/components/usePageCount";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp, toSgDate } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { canVoidReferral, stampOrder } from "../domain/referralRows";
import type { Referral } from "../types";

const matchesDate = (iso: string, term: string) =>
  toSgDate(iso).includes(term) || formatSgStamp(iso, DMY).includes(term);

type Column = "referrer" | "referee" | "created_at" | "status" | "converted_at";
const identity = (r: Referral) => r.id;
const status = (r: Referral) => r.status === "converted" ? "Converted"
  : r.status === "void" ? `Void${r.void_reason ? ` · ${r.void_reason}` : ""}` : "Pending";
const columns: LocalColumn<Referral, Column>[] = [
  { key: "referrer", label: "Referrer", text: r => r.referrer, value: r => r.referrerId },
  { key: "referee", label: "Friend", text: r => r.referee, value: r => r.refereeId },
  { key: "created_at", label: "Joined", text: r => formatSgStamp(r.created_at, DMY),
    search: (r, term) => matchesDate(r.created_at, term), sort: r => stampOrder(r.created_at) },
  { key: "status", label: "Status", text: status },
  { key: "converted_at", label: "Converted", text: r => r.converted_at && formatSgStamp(r.converted_at, DMY),
    search: (r, term) => !!r.converted_at && matchesDate(r.converted_at, term),
    sort: r => r.converted_at && stampOrder(r.converted_at) },
];

export function ReferralsSection({
  count,
  referrals,
  busy,
  onVoid,
}: {
  count?: PageCount;
  referrals: Referral[];
  busy: boolean;
  onVoid: (id: string) => void;
}) {
  const table = useLocalTable(referrals, columns, identity, { key: "created_at", dir: "desc" });
  return (
    <section className="mb-8">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4">
        <h2 className="text-headline font-semibold text-ink">Referrals</h2>
        <ListCount noun="referrals" total={count} narrowed={table.narrowed} shown={table.total} />
      </div>
      {referrals.length === 0 ? (
        <p className="text-body text-ink-muted">No referrals yet.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              aria-label="Search referrals"
              placeholder="Search referrals…"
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
              {!table.total && <Tr><Td colSpan={6} className="text-ink-muted">No matching referrals.</Td></Tr>}
              {table.visible.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium text-ink">{r.referrer}</Td>
                  <Td>{r.referee}</Td>
                  <Td>{formatSgStamp(r.created_at, DMY)}</Td>
                  <Td>
                    <StatusBadge status={status(r)} />
                  </Td>
                  <Td>{r.converted_at ? formatSgStamp(r.converted_at, DMY) : "—"}</Td>
                  <Td>
                    {canVoidReferral(r) && (
                      <Button variant="danger" size="sm" onClick={() => onVoid(r.id)} disabled={busy}>
                        Void referral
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
