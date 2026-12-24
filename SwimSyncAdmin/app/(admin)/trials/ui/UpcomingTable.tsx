import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useUpcomingTable } from "@/components/useUpcomingTable";
import { Button } from "@/components/Button";
import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { SearchBox, Toolbar } from "@/components/ui/Toolbar";
import { longDay } from "@/lib/longDay";
import type { TrialsState } from "../domain/useTrials";

export function UpcomingTable(p: { t: TrialsState; canBook: boolean }) {
  const table = useUpcomingTable(p.t.upcoming, "Class");
  const count = usePageCount(p.t.upcoming.length, { loading: p.t.loading, failed: p.t.loadFailed });
  const empty = !p.t.loading && !p.t.loadFailed && !table.narrowed && table.total === 0;
  const startsHere = empty && p.canBook;
  const book = <Button disabled={p.t.pickerFailed || p.t.pickerLoading} onClick={() => p.t.setBookOpen(true)}>Book a trial</Button>;

  return (
    <>
      <Toolbar end={p.canBook && !startsHere && book}>
        <SearchBox label="Search trials" value={table.search} onChange={table.onSearch} />
        <TableFilters {...table.filterProps} />
        <ListCount noun="upcoming trials" total={count} narrowed={table.narrowed} shown={table.total} />
      </Toolbar>
      {empty ? (
        <EmptyState title="No trials booked." action={startsHere && book} />
      ) : (
        <Table>
          <Thead>
            <Th sort={table.sort} sortKey="student_name">Child</Th>
            <Th sort={table.sort} sortKey="class_title">Class</Th>
            <Th sort={table.sort} sortKey="session_date" className="whitespace-nowrap">Date</Th>
            <Th sort={table.sort} sortKey="marked">Status</Th>
            <Th>Actions</Th>
          </Thead>
          <Tbody>
            {table.total === 0 ? (
              <Tr>
                <Td>{table.narrowed ? "No matching trials." : "No trials booked."}</Td>
                <Td>{""}</Td><Td>{""}</Td><Td>{""}</Td><Td>{""}</Td>
              </Tr>
            ) : (
              table.visible.map((b) => (
                <Tr key={b.id}>
                  <Td className="font-medium text-ink">
                    <Person name={table.child(b)} />
                    <span className="ml-1.5">
                      <PackageChip coverage={p.t.covMap.get(b.student_id)} />
                    </span>
                  </Td>
                  <Td><ClassName title={table.lesson(b)} colour={b.class_colour} /></Td>
                  <Td>{longDay(b.session_date)}</Td>
                  <Td><Tag tone={b.marked ? "success" : "info"}>{table.status(b)}</Tag></Td>
                  <Td>
                    <RowMenu label={`More actions for ${table.child(b)}`}>
                      <RowMenuItem destructive onClick={() => p.t.handleCancel(b.id)}>Cancel</RowMenuItem>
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
