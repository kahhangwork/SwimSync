import { Tag } from "@/components/ui/Tag";
import { Button } from "@/components/Button";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { formatSgDate } from "@/lib/lessonDates";
import { StatusBadge } from "@/components/StatusBadge";
import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { STATUS_LABELS } from "../constants";
import type { AttendanceRecord, AttendanceRow } from "../types";

type Props = {
  loading: boolean;
  visible: AttendanceRecord[];
  loadError: string | null;
  anyFilter: boolean;
  covMap: Map<string, StudentCoverage>;
  sort: TableSort<AttendanceRecord>;
  canBookMakeup: (a: AttendanceRow) => boolean;
  openMakeup: (a: AttendanceRow) => void;
};

export function AttendanceTable({
  loading,
  visible,
  loadError,
  anyFilter,
  covMap,
  sort,
  canBookMakeup,
  openMakeup,
}: Props) {
  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="student_name">Student</Th>
        <Th sort={sort} sortKey="class_title">Class</Th>
        <Th sort={sort} sortKey="coach_name">Coach</Th>
        <Th sort={sort} sortKey="session_date" firstDir="desc">Date</Th>
        <Th sort={sort} sortKey="status">Status</Th>
        <Th>Actions</Th>
      </Thead>
      <Tbody>
        {loading ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={6}>
              Loading…
            </Td>
          </Tr>
        ) : visible.length === 0 ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={6}>
              {loadError
                ? "Could not load the records — see the error above."
                : anyFilter
                ? "No records match these filters."
                : "No records found."}
            </Td>
          </Tr>
        ) : (
          visible.map((a) => (
            <Tr key={a.id}>
              <Td className="font-medium text-ink">
                {a.student_name}
                <span className="ml-1.5">
                  <PackageChip coverage={covMap.get(a.student_id)} />
                </span>
              </Td>
              <Td>{a.class_title}</Td>
              <Td>
                {a.coach_name ?? (a.main_coach_id ? "Unknown coach" : "—")}
                {a.is_cover && a.main_coach_id && (
                  <Tag tone="info" className="ml-1.5">
                    Cover
                  </Tag>
                )}
                {a.shadow_coach_names.length > 0 && (
                  <span className="ml-1.5">
                    <FirstOfMany
                      about={`shadow coaches for ${a.student_name}`}
                      items={a.shadow_coach_names.map(name => `+ ${name} (shadow)`)}
                    />
                  </span>
                )}
              </Td>
              <Td>
                {formatSgDate(a.session_date, { day: "numeric", month: "short", year: "numeric" })}
              </Td>
              <Td>
                <StatusBadge status={STATUS_LABELS[a.status] ?? a.status} />
              </Td>
              <Td>
                {canBookMakeup(a) && (
                  <Button size="sm" variant="outline" onClick={() => openMakeup(a)}>
                    Book make-up
                  </Button>
                )}
              </Td>
            </Tr>
          ))
        )}
      </Tbody>
    </Table>
  );
}
