import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { TableFilters } from "@/components/TableFilters";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { Tag } from "@/components/ui/Tag";
import { longDay } from "@/lib/longDay";
import { TablePager } from "@/components/TablePager";
import type { HolidaysState } from "../domain/useHolidays";
import type { Holiday, HolidayColumn } from "../types";

type Props = {
  readOnly?: boolean;
  reviewed?: boolean;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  note?: React.ReactNode;
  holidays: Holiday[];
  table: HolidaysState["table"];
  loading: boolean;
  busy: boolean;
  onChoose?: (date: string) => void;
  onVoid: (h: Holiday) => void;
  onUnvoid: (h: Holiday) => void;
  onRemove: (h: Holiday) => void;
};

export function HolidaysTable({ readOnly, reviewed, count, actions, note, holidays, table, loading, busy, onChoose, onVoid, onUnvoid, onRemove }: Props) {
  const { query, sort } = table;
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;

  return (
    <>
      <Toolbar className={note ? "mb-2" : undefined} end={actions}>
        <SearchBox label="Search holidays" value={query.search} onChange={search => table.change({ search })} />
        <TableFilters<HolidayColumn>
          columns={[
            { key: "holiday_date", label: "Date" },
            { key: "name", label: "Holiday" },
            { key: "void_count", label: "Attendance" },
          ]}
          filters={query.filters}
          loadChoices={table.loadChoices}
          onChange={table.setFilters}
          onClear={table.clearAll}
          narrowed={narrowed}
        />
        {count}
      </Toolbar>
      {note}
      {table.error !== null ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load holidays. <Button variant="ghost" onClick={table.reload}>Retry</Button>
        </div>
      ) : (
        <>
          <Table>
            <Thead>
              <Th sort={sort} sortKey="holiday_date">Date</Th>
              <Th sort={sort} sortKey="name">Holiday</Th>
              <Th sort={sort} sortKey="void_count">Attendance</Th>
              {!readOnly && <Th>Actions</Th>}
            </Thead>
            <Tbody>
              {loading ? (
                <Tr>
                  <Td className="py-8 text-center text-ink-muted" colSpan={readOnly ? 3 : 4}>
                    Loading…
                  </Td>
                </Tr>
              ) : holidays.length === 0 ? (
                <Tr>
                  <Td className="py-8 text-center text-ink-muted" colSpan={readOnly ? 3 : 4}>
                    {narrowed ? "No matching holidays." : readOnly ? "No holidays yet." : "No holidays yet. Import a CSV or add one."}
                  </Td>
                </Tr>
              ) : (
                holidays.map((h) => {
                  const voided = h.void_count;
                  return (
                    <Tr key={h.id}>
                      <Td className="font-medium text-ink">{longDay(h.holiday_date)}</Td>
                      <Td>{h.name}</Td>
                      <Td>
                        {voided > 0 ? (
                          <Tag tone="success">{reviewed ? `${voided} holiday mark${voided === 1 ? "" : "s"}` :
                            `Voided, ${voided} attendance record${voided === 1 ? "" : "s"}`}</Tag>
                        ) : (
                          <Tag tone="neutral">{reviewed ? "No holiday marks" : "Not voided"}</Tag>
                        )}
                      </Td>
                      {!readOnly && <Td>
                        <div className="flex items-center gap-1">
                          {voided > 0 ? (
                            <Button size="sm" variant="outline" onClick={() => onUnvoid(h)} disabled={busy}>
                              Restore
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => onVoid(h)} disabled={busy}>
                              Void lessons
                            </Button>
                          )}
                          {onChoose && (
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChoose(h.holiday_date)}>
                              Choose classes
                            </Button>
                          )}
                          <RowMenu>
                            <RowMenuItem destructive disabled={busy} onClick={() => onRemove(h)}>
                              Remove
                            </RowMenuItem>
                          </RowMenu>
                        </div>
                      </Td>}
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
          <TablePager offset={query.offset} limit={query.limit} total={table.total}
            pending={loading} disabled={loading} onOffset={table.setOffset} />
        </>
      )}
    </>
  );
}
