import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useUpcomingTable } from "@/components/useUpcomingTable";
import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { formatSgDate } from "@/lib/lessonDates";
import type { MakeupsState } from "../domain/useMakeups";

export function UpcomingTable(p: { m: MakeupsState }) {
  const table = useUpcomingTable(p.m.upcoming, "Joining");
  const count = usePageCount(p.m.upcoming.length, { loading: p.m.loading, failed: p.m.loadFailed });

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4">
          <h2 className="text-body font-semibold text-ink-secondary">Upcoming</h2>
          <ListCount noun="upcoming make-ups" total={count} narrowed={table.narrowed} shown={table.total} />
        </div>
        <Button disabled={p.m.pickerLoading || p.m.pickerFailed} onClick={() => p.m.setBookOpen(true)}>Book a make-up</Button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input aria-label="Search make-ups" placeholder="Search make-ups" value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body" />
        <TableFilters {...table.filterProps} />
      </div>
      <Table>
        <Thead>
          <Th sort={table.sort} sortKey="student_name">Child</Th>
          <Th sort={table.sort} sortKey="class_title">Joining</Th>
          <Th sort={table.sort} sortKey="session_date" className="whitespace-nowrap">Date</Th>
          <Th sort={table.sort} sortKey="marked">Status</Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {table.total === 0 ? (
            <Tr>
              <Td>{table.narrowed ? "No matching make-ups." : "No make-ups booked."}</Td>
              <Td>{""}</Td><Td>{""}</Td><Td>{""}</Td><Td>{""}</Td>
            </Tr>
          ) : (
            table.visible.map((b) => (
              <Tr key={b.id}>
                <Td className="font-medium text-ink">{table.child(b)}</Td>
                <Td>{table.lesson(b)}</Td>
                <Td>{formatSgDate(b.session_date)}</Td>
                <Td>
                  {table.status(b)}
                </Td>
                <Td>
                  <Button size="sm" variant="outline" disabled={p.m.cancelling} onClick={() => p.m.handleCancel(b.id)}>
                    Cancel
                  </Button>
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
    </>
  );
}
