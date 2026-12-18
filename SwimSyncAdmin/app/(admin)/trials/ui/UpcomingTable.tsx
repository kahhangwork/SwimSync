import { Button } from "@/components/Button";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import { formatSgDate } from "@/lib/lessonDates";
import type { TrialsState } from "../domain/useTrials";

export function UpcomingTable(p: { t: TrialsState }) {
  const count = usePageCount(p.t.upcoming.length, { loading: p.t.loading, failed: p.t.loadFailed });

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4">
          <h2 className="text-body font-semibold text-ink-secondary">Upcoming</h2>
          <ListCount noun="upcoming trials" total={count} />
        </div>
        <Button onClick={() => p.t.setBookOpen(true)}>Book a trial</Button>
      </div>
      <Table>
        <Thead>
          <Th sort={p.t.trialSort} sortKey="student_name">Child</Th>
          <Th sort={p.t.trialSort} sortKey="class_title">Class</Th>
          <Th sort={p.t.trialSort} sortKey="session_date" className="whitespace-nowrap">Date</Th>
          <Th sort={p.t.trialSort} sortKey="marked">Status</Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {p.t.upcoming.length === 0 ? (
            <Tr>
              <Td className="text-ink-muted">No trials booked.</Td>
              <Td>{""}</Td><Td>{""}</Td><Td>{""}</Td><Td>{""}</Td>
            </Tr>
          ) : (
            p.t.visibleTrials.map((b) => (
              <Tr key={b.id}>
                <Td className="font-medium text-ink">
                  {b.student_name}
                  <span className="ml-1.5">
                    <PackageChip coverage={p.t.covMap.get(b.student_id)} />
                  </span>
                </Td>
                <Td className="text-ink-muted">{b.class_title}</Td>
                <Td className="text-ink-muted whitespace-nowrap">{formatSgDate(b.session_date)}</Td>
                <Td className="text-ink-muted">
                  {b.marked ? "Marked" : "Awaiting the lesson"}
                </Td>
                <Td>
                  <button
                    onClick={() => p.t.handleCancel(b.id)}
                    className="rounded-control border border-border px-2.5 py-1 text-label font-semibold text-ink-secondary hover:bg-ground"
                  >
                    Cancel
                  </button>
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
    </>
  );
}
