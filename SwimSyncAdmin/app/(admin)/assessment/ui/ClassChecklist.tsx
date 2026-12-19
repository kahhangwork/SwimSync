import { Tag } from "@/components/ui/Tag";
import Link from "next/link";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import type { DayOfWeek } from "@/lib/lessonDates";
import { DAY_LABEL } from "../constants";
import type { ClassRow } from "../types";

export function ClassChecklist(p: {
  rows: ClassRow[];
  loading: boolean;
  since: string;
  today: DayOfWeek | null;
}) {
  return (
    <Table>
      <Thead>
        <Th>Class</Th>
        <Th>Day</Th>
        <Th>Coach</Th>
        <Th>Location</Th>
        <Th>This round</Th>
      </Thead>
      <Tbody>
        {p.loading ? (
          <Tr>
            <Td className="py-8 text-center text-ink-muted" colSpan={5}>
              Loading…
            </Td>
          </Tr>
        ) : p.rows.length === 0 ? (
          <Tr>
            <Td className="py-8 text-center text-ink-muted" colSpan={5}>
              No active classes.
            </Td>
          </Tr>
        ) : (
          p.rows.map((r) => {
            const done = r.total > 0 && r.assessed === r.total;
            return (
              <Tr key={r.id}>
                <Td className="font-medium text-ink">
                  <Link
                    href={`/assessment/${r.id}?since=${p.since}`}
                    className="text-primary hover:underline"
                  >
                    {r.title}
                  </Link>
                </Td>
                <Td>
                  {DAY_LABEL[r.day_of_week] ?? r.day_of_week}
                  {r.day_of_week === p.today ? (
                    <Tag tone="info" className="ml-2">
                      Today
                    </Tag>
                  ) : null}
                </Td>
                <Td>{r.coach ?? "—"}</Td>
                <Td>{r.location ?? "—"}</Td>
                <Td>
                  <Tag tone={r.total === 0 ? "neutral" : done ? "success" : "warning"}>
                    {r.total === 0
                      ? "No children"
                      : `${r.assessed} of ${r.total} assessed`}
                  </Tag>
                  {r.blocked > 0 ? (
                    <Tag tone="neutral" className="ml-2">
                      {r.blocked} {r.blocked === 1 ? "child needs" : "children need"} a level
                    </Tag>
                  ) : null}
                </Td>
              </Tr>
            );
          })
        )}
      </Tbody>
    </Table>
  );
}
