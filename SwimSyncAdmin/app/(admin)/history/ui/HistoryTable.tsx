import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { diffSnapshots, formatAuditValue, actorLabel } from "../domain/auditDiff";
import { distinctNames, LESSON_FIELDS, subjectName, substituteLesson, withNames } from "../domain/auditNames";
import { ACTION_LABEL, entityLabel, formatWhen, KIND_LABEL } from "../domain/historyRows";
import type { AuditNames, AuditRow } from "../types";

type Props = { sort?: TableSort<AuditRow>; rows: AuditRow[]; names?: AuditNames; loading: boolean; anyFilter: boolean };

export function HistoryTable({ sort, rows, names = {}, loading, anyFilter }: Props) {
  if (!loading && !anyFilter && rows.length === 0) return <EmptyState title="No changes recorded." />;

  const shown = distinctNames(names);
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
              No changes match these filters.
            </Td>
          </Tr>
        ) : (
          rows.map((r) => {
            const diff = diffSnapshots(r.old_value, r.new_value);
            const who = actorLabel(r.actor_id, r.actor_name);
            const lesson = substituteLesson(r, shown);
            const subject = lesson ?? subjectName(r, shown);
            const changes = lesson ? diff.changes.filter((c) => !LESSON_FIELDS.includes(c.field)) : diff.changes;
            const action = ACTION_LABEL.get(r.action);
            return (
              <Tr key={r.id}>
                <Td className="tabular-nums">
                  {formatWhen(r.created_at)}
                </Td>
                <Td>
                  {r.actor_id && who === r.actor_name ? <Person name={who} /> : who}
                </Td>
                <Td>
                  <span className="font-medium text-ink" title={r.action}>
                    {action ?? KIND_LABEL[diff.kind]}
                  </span>
                  {!action && <>{" "}<span className="text-ink-muted">{entityLabel(r.entity_type)}</span></>}
                </Td>
                <Td>
                  {subject && <><span title={r.entity_id}>{subject}</span> · </>}
                  {changes.length === 0 ? (
                    r.action
                  ) : (
                  <FirstOfMany
                    about={`changes to ${entityLabel(r.entity_type)}`}
                    items={changes.map((c) => {
                      const [from, to] = [c.from, c.to].map((value) => {
                        const stored = formatAuditValue(value);
                        const text = formatAuditValue(withNames(c.field, value, shown));
                        return { text, title: text === stored ? undefined : stored };
                      });
                      return (
                        <span key={c.field}>
                          <span className="font-medium text-ink-secondary">
                            {c.field}
                          </span>
                          :{" "}
                          {diff.kind === "created" ? (
                            <span className="font-medium text-ink" title={to.title}>
                              {to.text}
                            </span>
                          ) : diff.kind === "deleted" ? (
                            <span className="text-ink-muted line-through" title={from.title}>
                              {from.text}
                            </span>
                          ) : (
                            <>
                              <span className="text-ink-muted line-through" title={from.title}>
                                {from.text}
                              </span>{" "}
                              <span className="text-ink-muted">→</span>{" "}
                              <span className="font-medium text-ink" title={to.title}>
                                {to.text}
                              </span>
                            </>
                          )}
                        </span>
                      );
                    })}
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
