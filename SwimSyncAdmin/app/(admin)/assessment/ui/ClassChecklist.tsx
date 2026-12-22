import { useMemo } from "react";
import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { dayOfWeekOrder } from "@/lib/tableSort";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Meter } from "@/components/ui/Meter";
import { Tag } from "@/components/ui/Tag";
import Link from "next/link";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import type { DayOfWeek } from "@/lib/lessonDates";
import { DAY_LABEL } from "../constants";
import type { ClassRow } from "../types";

type Column = "initial" | "title" | "day_of_week" | "coach" | "location" | "round";
const identity = (row: ClassRow) => row.id;
const day = (row: ClassRow) => DAY_LABEL[row.day_of_week] ?? row.day_of_week;
const progress = (row: ClassRow) => row.total === 0 ? "No children" : `${row.assessed} of ${row.total} assessed`;
const blocked = (row: ClassRow) => `${row.blocked} ${row.blocked === 1 ? "child needs" : "children need"} a level`;
const round = (row: ClassRow) => row.blocked ? `${progress(row)} · ${blocked(row)}` : progress(row);

function labels(rows: ClassRow[], field: "title" | "coach" | "location", id: (row: ClassRow) => string) {
  const ids = new Map<string, Set<string>>();
  for (const row of rows) {
    const name = row[field];
    if (!name) continue;
    const values = ids.get(name) ?? new Set<string>();
    values.add(id(row));
    ids.set(name, values);
  }
  return (row: ClassRow) => {
    const name = row[field];
    return name && ids.get(name)?.size !== 1 ? `${name} · ${id(row)}` : name;
  };
}

export function ClassChecklist(p: {
  rows: ClassRow[];
  loading: boolean;
  since: string;
  today: DayOfWeek | null;
}) {
  const columns = useMemo<LocalColumn<ClassRow, Column>[]>(() => [
    { key: "initial", label: "", text: () => null,
      sort: r => `${r.day_of_week === p.today ? 0 : 1}:${r.start_time}:${dayOfWeekOrder(r.day_of_week)}` },
    { key: "title", label: "Class", text: labels(p.rows, "title", identity), value: identity, sort: r => r.title,
      search: (r, term) => !!r.title?.toLowerCase().includes(term) },
    { key: "day_of_week", label: "Day", text: day, value: r => r.day_of_week,
      sort: r => dayOfWeekOrder(r.day_of_week),
      search: (r, term) => day(r).toLowerCase().includes(term) || (r.day_of_week === p.today && "today".includes(term)) },
    { key: "coach", label: "Coach", text: labels(p.rows, "coach", r => r.coach_id),
      value: r => r.coach ? r.coach_id : null, sort: r => r.coach,
      search: (r, term) => !!r.coach?.toLowerCase().includes(term) },
    { key: "location", label: "Location", text: labels(p.rows, "location", r => r.location_id),
      value: r => r.location ? r.location_id : null, sort: r => r.location,
      search: (r, term) => !!r.location?.toLowerCase().includes(term) },
    { key: "round", label: "This round", text: round, sort: r => r.total ? round(r) : null },
  ], [p.rows, p.today]);
  const table = useLocalTable(p.rows, columns, identity, { key: "initial", dir: "asc" });
  const displayed = columns.filter(c => c.key !== "initial");
  return (
    <>
      {!p.loading && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <input aria-label="Search classes" placeholder="Search classes" value={table.search}
            onChange={e => table.onSearch(e.target.value)}
            className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body" />
          <TableFilters {...table.filterProps} columns={displayed} />
          <ListCount noun="classes" total={p.rows.length} narrowed={table.narrowed} shown={table.total} />
        </div>
      )}
      {!p.loading && !p.rows.length && !table.narrowed ? (
        <EmptyState
          title="No active classes."
          action={<Link href="/classes" className="font-medium text-primary hover:underline">Go to Classes</Link>}
        />
      ) : (
        <Table>
          <Thead>
            {displayed.map(c => (
              <Th key={c.key} sort={table.sort} sortKey={c.key}>{c.label}</Th>
            ))}
          </Thead>
          <Tbody>
            {p.loading ? (
              <Tr>
                <Td className="py-8 text-center text-ink-muted" colSpan={5}>
                  Loading…
                </Td>
              </Tr>
            ) : !table.total ? (
              <Tr>
                <Td className="py-8 text-center text-ink-muted" colSpan={5}>
                  No matching classes.
                </Td>
              </Tr>
            ) : (
              table.visible.map((r) => {
                const done = r.total > 0 && r.assessed === r.total;
                return (
                  <Tr key={r.id}>
                    <Td className="font-medium text-ink">
                      <Link
                        href={`/assessment/${r.id}?since=${p.since}`}
                        className="text-primary hover:underline"
                      >
                        <ClassName title={r.title} colour={r.colour} />
                      </Link>
                    </Td>
                    <Td>
                      {day(r)}
                      {r.day_of_week === p.today ? (
                        <Tag tone="info" className="ml-2">
                          Today
                        </Tag>
                      ) : null}
                    </Td>
                    <Td>{r.coach ?? "—"}</Td>
                    <Td>{r.location ?? "—"}</Td>
                    <Td className="max-[1439px]:[&_[aria-hidden]]:hidden">
                      <Meter
                        value={r.assessed}
                        max={r.total}
                        label={
                          <Tag tone={r.total === 0 ? "neutral" : done ? "success" : "warning"}>
                            {progress(r)}
                          </Tag>
                        }
                      />
                      {r.blocked > 0 ? (
                        <Tag tone="neutral" className="ml-2">
                          {blocked(r)}
                        </Tag>
                      ) : null}
                    </Td>
                  </Tr>
                );
              })
            )}
          </Tbody>
        </Table>
      )}
      {!p.loading && <TablePager {...table.pager} />}
    </>
  );
}
