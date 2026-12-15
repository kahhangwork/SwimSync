
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,
  useTableSort,
} from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import type { StudentCoverage } from "@/lib/packageCoverage";
import type { StudentRow, TenantRow } from "../types";

export function StudentMoveSection({
  tenants,
  students,
  covMap,
  moving,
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
  moveNonce: number;
  search: string;
  setSearch: (v: string) => void;
  message: string | null;
  onSearch: () => void;
  onMove: (studentId: string, tenantId: string) => void;
}) {
  const studentSort = useTableSort<StudentRow>({
    key: "full_name",
    accessors: {
      tenant: (s) =>
        tenants.find((t) => t.tenant_id === s.tenant_id)?.display_name ?? null,
      is_active: (s) => !s.is_active,
    },
  });
  const visibleStudents = studentSort.apply(students);

  return (
      <div data-platform-card className="rounded-card border border-border bg-surface p-4">
        <h2 className="text-body font-semibold text-ink">
          Move a student to another business
        </h2>
        <p className="mt-1 mb-3 text-body text-ink-secondary">
          For when a parent entered the wrong join code. Moving closes any active
          class enrolment — attendance and billing history stay with the business
          that recorded them.
        </p>

        <div className="mb-4 flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
            placeholder="Search a child's name"
            className="flex-1 rounded-control border border-border-strong px-3 py-2 text-body"
          />
          <button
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
                  <Td>
                    {s.full_name}
                    <span className="ml-1.5">
                      <PackageChip coverage={covMap.get(s.id)} />
                    </span>
                  </Td>
                  <Td>
                    {tenants.find((t) => t.tenant_id === s.tenant_id)?.display_name ??
                      "—"}
                  </Td>
                  <Td>{s.is_active ? "Active" : "Inactive"}</Td>
                  <Td>
                    <select
                      key={`move-${s.id}-${moveNonce}`}
                      defaultValue=""
                      disabled={moving === s.id}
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
                            {t.display_name}
                          </option>
                        ))}
                    </select>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        )}
      </div>
  );
}
