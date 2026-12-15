
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,
  useTableSort,
} from "@/components/Table";
import { formatSgDate, toSgDate } from "@/lib/lessonDates";
import type { StrandedParent } from "../types";

export function StrandedPanel({ stranded }: { stranded: StrandedParent[] }) {
  const strandedSort = useTableSort<StrandedParent>({ key: "joined_at", dir: "desc" });
  const visibleStranded = strandedSort.apply(stranded);

  return (
              <div data-platform-card className="mb-8 rounded-card border border-status-warning-border bg-status-warning-bg p-4">
          <h2 className="text-body font-semibold text-ink">
            Signed up but not in any business ({stranded.length})
          </h2>
          <p className="mt-1 mb-3 text-body text-ink-secondary">
            These parents registered but never entered a join code, so no
            business can see them. They are stuck until someone gives them one.
          </p>
          <Table>
            <Thead>
              <Th sort={strandedSort} sortKey="full_name">Parent</Th>
              <Th sort={strandedSort} sortKey="email">Email</Th>
              <Th sort={strandedSort} sortKey="joined_at" firstDir="desc">Registered</Th>
            </Thead>
            <Tbody>
              {visibleStranded.map((p) => (
                <Tr key={p.parent_id}>
                  <Td>{p.full_name ?? "—"}</Td>
                  <Td>{p.email ?? "—"}</Td>
                  <Td>{formatSgDate(toSgDate(p.joined_at))}</Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </div>
  );
}
