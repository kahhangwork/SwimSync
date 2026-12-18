
import { Tag } from "@/components/ui/Tag";
import { Button } from "@/components/Button";
import { formatSgStamp } from "@/lib/lessonDates";
import { Table, Thead, Th, Tbody, Tr, Td, useTableSort } from "@/components/Table";
import { StatusBadge } from "@/components/StatusBadge";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { isUnclaimed, statusLabel } from "../domain/studentRows";
import type { StudentRow } from "../types";
import { LevelSelect } from "./LevelSelect";
import { capitalizeDay } from "@/lib/utils";

export type StudentTableProps = {
  students: StudentRow[];
  loading: boolean;
  levels: { id: string; label: string }[];
  savingLevelFor: string | null;
  onSetLevel: (s: StudentRow, levelId: string | null) => void;
  covMap: Map<string, StudentCoverage>;
  busyId: string | null;
  onActions: (s: StudentRow) => void;
  statusFilter: string;
};

export function StudentTable(p: StudentTableProps) {
  const sort = useTableSort<StudentRow>({
    key: "class_sort_key",
    accessors: {
      status: (s) => statusLabel(s),
      parent_name: (s) => (isUnclaimed(s) ? "No parent account" : s.parent_name),
    },
  });
  const visible = sort.apply(p.students);

  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="full_name">Student</Th>
        <Th sort={sort} sortKey="level_label">Level</Th>
        <Th sort={sort} sortKey="parent_name">Parent</Th>
        <Th>Package</Th>
        <Th>Left</Th>
        <Th>Expires</Th>
        <Th sort={sort} sortKey="status">Status</Th>
        <Th sort={sort} sortKey="class_sort_key">Class</Th>
        <Th sort={sort} sortKey="coach_name">Coach</Th>
        <Th>Actions</Th>
      </Thead>
      <Tbody>
        {p.loading ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={7}>
              Loading…
            </Td>
          </Tr>
        ) : visible.length === 0 ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={7}>
              No students found.
              {p.statusFilter !== "All" && ` Showing ${p.statusFilter} only — try All.`}
            </Td>
          </Tr>
        ) : (
          visible.map((s) => (
            <Tr key={s.id}>
              <Td className="font-medium text-ink">{s.full_name}</Td>
              <Td>
                <LevelSelect
                  student={s}
                  levels={p.levels}
                  saving={p.savingLevelFor === s.id}
                  onChange={(levelId) => p.onSetLevel(s, levelId)}
                />
              </Td>
              <Td className="text-ink-muted">
                {isUnclaimed(s) ? (
                  <Tag
                    tone="warning"
                    title="Added by a coach before this family registered. Their billable lessons cannot be invoiced until the parent has an account."
                  >
                    No parent account
                  </Tag>
                ) : (
                  s.parent_name
                )}
              </Td>
              {(() => {
                const cov = p.covMap.get(s.id);
                const adHoc = !cov || cov.coverage === "ad_hoc";
                const amber = cov?.low ? "text-status-warning-text font-medium" : "text-ink-secondary";
                return (
                  <>
                    <Td className={adHoc ? "text-ink-muted" : amber}>
                      {adHoc ? "Ad-hoc" : cov?.packageName ?? "Package"}
                    </Td>
                    <Td className={adHoc ? "text-ink-muted" : amber}>
                      {adHoc || cov?.lessonsRemaining == null
                        ? "—"
                        : `${cov.lessonsRemaining} left`}
                    </Td>
                    <Td className="text-ink-muted">
                      {adHoc || !cov?.expiresOn
                        ? "—"
                        : formatSgStamp(cov.expiresOn, { day: "numeric", month: "short", year: "numeric" })}
                    </Td>
                  </>
                );
              })()}
              <Td>
                {statusLabel(s) === "Assigned" ? (
                  <span className="text-ink-secondary">Assigned</span>
                ) : (
                  <StatusBadge status={statusLabel(s)} />
                )}
              </Td>
              <Td className="text-ink-muted">
                {s.classes.length === 0 ? (
                  "—"
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    {s.classes.map((c) => (
                      <span
                        key={c.id}
                        title={`${c.title}${c.coach_name ? ` · ${c.coach_name}` : ""}`}
                        className="inline-flex items-center rounded-tag border border-border bg-ground px-1.5 py-0.5 text-label text-ink-secondary"
                      >
                        {c.day ? capitalizeDay(c.day) : c.title}
                        {c.start ? ` ${c.start}` : ""}
                      </span>
                    ))}
                  </div>
                )}
              </Td>
              <Td className="text-ink-muted">
                {[...new Set(s.classes.map((c) => c.coach_name).filter(Boolean))].join(
                  ", "
                ) || "—"}
              </Td>
              <Td>
                <Button size="sm" variant="outline" onClick={() => p.onActions(s)} disabled={p.busyId === s.id}>
                  Actions
                </Button>
              </Td>
            </Tr>
          ))
        )}
      </Tbody>
    </Table>
  );
}
