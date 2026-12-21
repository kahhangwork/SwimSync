import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Check } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { HolidaysState } from "../domain/useHolidays";
import type { Holiday, HolidayColumn } from "../types";

type Props = {
  readOnly?: boolean;
  holidays: Holiday[];
  table: HolidaysState["table"];
  loading: boolean;
  busy: boolean;
  onVoid: (h: Holiday) => void;
  onUnvoid: (h: Holiday) => void;
  onRemove: (h: Holiday) => void;
};

export function HolidaysTable({ readOnly, holidays, table, loading, busy, onVoid, onUnvoid, onRemove }: Props) {
  const { query, sort } = table;
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          aria-label="Search holidays"
          placeholder="Search holidays..."
          value={query.search}
          onChange={event => table.change({ search: event.target.value })}
          className="w-72 max-w-full rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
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
      </div>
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
                      <Td className="font-medium text-ink">{h.holiday_date}</Td>
                      <Td>{h.name}</Td>
                      <Td>
                        {voided > 0 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-status-success-text">
                            <Check className="h-3.5 w-3.5" />
                            Voided · {voided} attendance record{voided === 1 ? "" : "s"}
                          </span>
                        ) : (
                          "Not voided"
                        )}
                      </Td>
                      {!readOnly && <Td>
                        <div className="flex items-center justify-end gap-1">
                          {voided > 0 ? (
                            <Button size="sm" variant="ghost" onClick={() => onUnvoid(h)} disabled={busy}>
                              Restore
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => onVoid(h)} disabled={busy}>
                              Void lessons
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
