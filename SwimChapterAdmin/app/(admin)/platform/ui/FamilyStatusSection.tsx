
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
import { FirstOfMany } from "@/components/ui/CellDetails";
import type { FamilyStatusRow } from "../types";

const familyId = (f: FamilyStatusRow) => JSON.stringify([f.parent_id, f.tenant_id]);

export function FamilyStatusSection({
  famSearch,
  setFamSearch,
  families,
  famMessage,
  onSearch,
}: {
  famSearch: string;
  setFamSearch: (v: string) => void;
  families: FamilyStatusRow[];
  famMessage: string | null;
  onSearch: () => void;
}) {
  type Key = "parent_name" | "email" | "tenant_name" | "family_active" | "children";
  const columns = useMemo<LocalColumn<FamilyStatusRow, Key>[]>(() => {
    const names = new Map<string, Set<string>>();
    for (const f of families) {
      const ids = names.get(f.tenant_name) ?? new Set<string>();
      ids.add(f.tenant_id);
      names.set(f.tenant_name, ids);
    }
    return [
      { key: "parent_name", label: "Parent", value: f => f.parent_id, sort: f => f.parent_name,
        text: f => f.parent_name + " · " + (f.email === "—" ? f.parent_id : f.email) },
      { key: "email", label: "Email", text: f => f.email === "—" ? null : f.email },
      { key: "tenant_name", label: "Business", value: f => f.tenant_id, sort: f => f.tenant_name,
        text: f => names.get(f.tenant_name)?.size === 1 ? f.tenant_name : f.tenant_name + " · " + f.tenant_id },
      { key: "family_active", label: "Family", text: f => f.family_active ? "Active" : "Inactive", sort: f => !f.family_active },
      { key: "children", label: "Children there", sort: f => f.children.length,
        text: f => f.children.map(c => c.full_name + (c.is_active ? "" : " (inactive)")).join(", ") || "none" },
    ];
  }, [families]);
  const table = useLocalTable(families, columns, familyId, { key: "parent_name", dir: "asc" });
  const { sort: familySort, visible: visibleFamilies } = table;

  return (
      <div data-platform-card className="mt-8 rounded-card border border-border bg-surface p-4">
        <h2 className="mb-3 text-lg font-semibold text-ink">Family status</h2>
        <div className="mb-4 flex gap-2">
          <input
            value={famSearch}
            onChange={(e) => { table.filterProps.onClear(); setFamSearch(e.target.value); }}
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
            placeholder="Search a parent's name or email"
            className="flex-1 rounded-control border border-border-strong px-3 py-2 text-body"
          />
          <button
            onClick={onSearch}
            className="rounded-control bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary-hover"
          >
            Search
          </button>
        </div>

        {famMessage && (
          <div className="mb-3 rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
            {famMessage}
          </div>
        )}

        {families.length > 0 && (
          <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <TableFilters {...table.filterProps} />
            {!table.total && <span>No matching results.</span>}
          </div>
          <Table>
            <Thead>
              <Th sort={familySort} sortKey="parent_name">Parent</Th>
              <Th sort={familySort} sortKey="email">Email</Th>
              <Th sort={familySort} sortKey="tenant_name">Business</Th>
              <Th sort={familySort} sortKey="family_active">Family</Th>
              <Th sort={familySort} sortKey="children">Children there</Th>
            </Thead>
            <Tbody>
              {visibleFamilies.map((f) => (
                <Tr key={familyId(f)}>
                  <Td className="font-medium text-ink">{f.parent_name}</Td>
                  <Td>{f.email}</Td>
                  <Td>{f.tenant_name}</Td>
                  <Td>{f.family_active ? "Active" : "Inactive"}</Td>
                  <Td>
                    {f.children.length === 0 ? (
                      "none"
                    ) : (
                      <FirstOfMany
                        about={`children of ${f.parent_name}`}
                        items={f.children.map((c, n) => (
                          <span key={n} className={c.is_active ? "" : "text-ink-muted line-through"}>
                            {c.full_name}
                          </span>
                        ))}
                      />
                    )}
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
