
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,
  useTableSort,
} from "@/components/Table";
import { FirstOfMany } from "@/components/ui/CellDetails";
import type { FamilyStatusRow } from "../types";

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
  const familySort = useTableSort<FamilyStatusRow>({
    key: "parent_name",
    accessors: {
      family_active: (f) => !f.family_active,
      children: (f) => f.children.length,
    },
  });
  const visibleFamilies = familySort.apply(families);

  return (
      <div data-platform-card className="mt-8 rounded-card border border-border bg-surface p-4">
        <h2 className="mb-3 text-lg font-semibold text-ink">Family status</h2>
        <div className="mb-4 flex gap-2">
          <input
            value={famSearch}
            onChange={(e) => setFamSearch(e.target.value)}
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
          <Table>
            <Thead>
              <Th sort={familySort} sortKey="parent_name">Parent</Th>
              <Th sort={familySort} sortKey="email">Email</Th>
              <Th sort={familySort} sortKey="tenant_name">Business</Th>
              <Th sort={familySort} sortKey="family_active">Family</Th>
              <Th sort={familySort} sortKey="children">Children there</Th>
            </Thead>
            <Tbody>
              {visibleFamilies.map((f, i) => (
                <Tr key={`${f.email}:${f.tenant_name}:${i}`}>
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
        )}
      </div>
  );
}
