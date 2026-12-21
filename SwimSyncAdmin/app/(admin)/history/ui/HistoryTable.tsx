import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { diffSnapshots, formatAuditValue, actorLabel } from "../domain/auditDiff";
import { formatWhen, KIND_LABEL } from "../domain/historyRows";
import type { AuditRow } from "../types";

type Props = { sort?: TableSort<AuditRow>; rows: AuditRow[]; loading: boolean; anyFilter: boolean };

export function HistoryTable({ sort, rows, loading, anyFilter }: Props) {
  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="created_at" firstDir="desc">When</Th>
        <Th sort={sort} sortKey="actor">Who</Th>
        <Th sort={sort} sortKey="what">What</Th>
        <Th sort={sort} sortKey="change">Change</Th>
      </Thead>
      <Tbody>
        {loading ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={4}>
              Loading…
            </Td>
          </Tr>
        ) : rows.length === 0 ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={4}>
              {anyFilter
                ? "No changes match these filters."
                : "No changes recorded."}
            </Td>
          </Tr>
        ) : (
          rows.map((r) => {
            const diff = diffSnapshots(r.old_value, r.new_value);
            return (
              <Tr key={r.id}>
                <Td className="tabular-nums">
                  {formatWhen(r.created_at)}
                </Td>
                <Td>
                  {actorLabel(r.actor_id, r.actor_name)}
                </Td>
                <Td>
                  <span className="font-medium text-ink" title={r.action}>
                    {KIND_LABEL[diff.kind]}
                  </span>{" "}
                  <span className="text-ink-muted">{r.entity_type}</span>
                </Td>
                <Td>
                  {diff.changes.length === 0 ? (
                    r.action
                  ) : (
                  <FirstOfMany
                    about={`changes to ${r.entity_type}`}
                    items={diff.changes.map((c) => (
                        <span key={c.field}>
                          <span className="font-medium text-ink-secondary">
                            {c.field}
                          </span>
                          :{" "}
                          {diff.kind === "created" ? (
                            <span className="font-medium text-ink">
                              {formatAuditValue(c.to)}
                            </span>
                          ) : diff.kind === "deleted" ? (
                            <span className="text-ink-muted line-through">
                              {formatAuditValue(c.from)}
                            </span>
                          ) : (
                            <>
                              <span className="text-ink-muted line-through">
                                {formatAuditValue(c.from)}
                              </span>{" "}
                              <span className="text-ink-muted">→</span>{" "}
                              <span className="font-medium text-ink">
                                {formatAuditValue(c.to)}
                              </span>
                            </>
                          )}
                        </span>
                    ))}
                  />
                  )}
                </Td>
              </Tr>
            );
          })
        )}
      </Tbody>
    </Table>
  );
}
