import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useUpcomingTable } from "@/components/useUpcomingTable";
import { Button } from "@/components/Button";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Tag } from "@/components/ui/Tag";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { longDay } from "@/lib/longDay";
import type { MakeupsState } from "../domain/useMakeups";

export function UpcomingTable(p: { m: MakeupsState; canBook: boolean }) {
  const table = useUpcomingTable(p.m.upcoming, "Joining");
  const count = usePageCount(p.m.upcoming.length, { loading: p.m.loading, failed: p.m.loadFailed });
  const empty = !p.m.loading && !p.m.loadFailed && !table.narrowed && table.total === 0;
  const startsHere = empty && p.canBook;
  const book = <Button disabled={p.m.pickerLoading || p.m.pickerFailed} onClick={() => p.m.setBookOpen(true)}>Book a make-up</Button>;

  return (
    <>
      <Toolbar end={p.canBook && !startsHere && book}>
        <SearchBox label="Search make-ups" value={table.search} onChange={table.onSearch} />
        <TableFilters {...table.filterProps} />
        <ListCount noun="upcoming make-ups" total={count} narrowed={table.narrowed} shown={table.total} />
      </Toolbar>
      {empty ? (
        <EmptyState title="No make-ups booked." action={startsHere && book} />
      ) : (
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
                  <Td className="font-medium text-ink"><Person name={table.child(b)} /></Td>
                  <Td><ClassName title={table.lesson(b)} colour={b.class_colour} /></Td>
                  <Td>{longDay(b.session_date)}</Td>
                  <Td><Tag tone={b.marked ? "success" : "info"}>{table.status(b)}</Tag></Td>
                  <Td>
                    <RowMenu>
                      <RowMenuItem destructive disabled={p.m.cancelling} onClick={() => p.m.handleCancel(b.id)}>
                        Cancel
                      </RowMenuItem>
                    </RowMenu>
                  </Td>
                </Tr>
              ))
            )}
          </Tbody>
        </Table>
      )}
      <TablePager {...table.pager} />
    </>
  );
}
