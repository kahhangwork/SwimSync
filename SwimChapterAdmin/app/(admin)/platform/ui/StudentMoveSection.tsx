
import { useMemo } from "react";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,

} from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import type { StudentCoverage } from "@/lib/packageCoverage";
import type { StudentRow, TenantRow } from "../types";

const studentId = (s: StudentRow) => s.id;

export function StudentMoveSection({
  tenants,
  students,
  covMap,
  moving,
  confirming,
  moveNonce,
  search,
  setSearch,
  message,
  onSearch,
  onMove,
}: {
  tenants: TenantRow[];
  students: StudentRow[];
  covMap: Map<string, StudentCoverage>;
  moving: string | null;
  confirming: boolean;
  moveNonce: number;
  search: string;
  setSearch: (v: string) => void;
  message: string | null;
  onSearch: () => void;
  onMove: (studentId: string, tenantId: string) => void;
}) {
  type Key = "full_name" | "tenant" | "is_active";
  const businesses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tenants) counts.set(t.display_name, (counts.get(t.display_name) ?? 0) + 1);
    return new Map(tenants.map(t => [t.tenant_id, counts.get(t.display_name) === 1
      ? t.display_name : t.display_name + " · " + t.join_code]));
  }, [tenants]);
  const columns = useMemo<LocalColumn<StudentRow, Key>[]>(() => {
    const counts = new Map<string, number>();
    for (const s of students) counts.set(s.full_name, (counts.get(s.full_name) ?? 0) + 1);
    return [
      { key: "full_name", label: "Child", value: s => s.id, sort: s => s.full_name,
        text: s => counts.get(s.full_name) === 1 ? s.full_name : s.full_name + " · " + s.id },
      { key: "tenant", label: "Currently with", value: s => s.tenant_id, text: s => businesses.get(s.tenant_id) ?? null },
      { key: "is_active", label: "Active?", text: s => s.is_active ? "Active" : "Inactive", sort: s => !s.is_active },
    ];
  }, [students, businesses]);
  const table = useLocalTable(students, columns, studentId, { key: "full_name", dir: "asc" });
  const { sort: studentSort, visible: visibleStudents } = table;

  return (
      <div data-platform-card className="rounded-card border border-border bg-surface p-4">
        <h2 className="mb-3 text-body font-semibold text-ink">
          Move a student to another business
        </h2>
        <div className="mb-4 flex gap-2">
          <input
            disabled={!!moving || confirming}
            value={search}
            onChange={(e) => { table.filterProps.onClear(); setSearch(e.target.value); }}
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
            placeholder="Search a child's name"
            className="flex-1 rounded-control border border-border-strong px-3 py-2 text-body"
          />
          <button
            disabled={!!moving || confirming}
            onClick={onSearch}
            className="rounded-control bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary-hover"
          >
            Search
          </button>
        </div>

        {message && (
          <div className="mb-3 rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
            {message}
          </div>
        )}

        {students.length > 0 && (
          <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <TableFilters {...table.filterProps} />
            {!table.total && <span>No matching results.</span>}
          </div>
          <Table>
            <Thead>
              <Th sort={studentSort} sortKey="full_name">Child</Th>
              <Th sort={studentSort} sortKey="tenant">Currently with</Th>
              <Th sort={studentSort} sortKey="is_active">Active?</Th>
              <Th>Move to</Th>
            </Thead>
            <Tbody>
              {visibleStudents.map((s) => (
                <Tr key={s.id}>
                  <Td className="font-medium text-ink">
                    {columns[0].text(s)}
                    <span className="ml-1.5">
                      <PackageChip coverage={covMap.get(s.id)} />
                    </span>
                  </Td>
                  <Td>
                    {businesses.get(s.tenant_id) ??
                      "—"}
                  </Td>
                  <Td>{s.is_active ? "Active" : "Inactive"}</Td>
                  <Td>
                    <select
                      key={`move-${s.id}-${moveNonce}`}
                      defaultValue=""
                      disabled={moving !== null || confirming}
                      onChange={(e) =>
                        e.target.value && onMove(s.id, e.target.value)
                      }
                      className="rounded-control border border-border-strong px-2 py-1 text-body"
                    >
                      <option value="">
                        {moving === s.id ? "Moving…" : "Choose…"}
                      </option>
                      {tenants
                        .filter((t) => t.tenant_id !== s.tenant_id)
                        .map((t) => (
                          <option key={t.tenant_id} value={t.tenant_id}>
                            {businesses.get(t.tenant_id)}
                          </option>
                        ))}
                    </select>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
          <TablePager {...table.pager} />
          </>
        )}
      </div>
  );
}
