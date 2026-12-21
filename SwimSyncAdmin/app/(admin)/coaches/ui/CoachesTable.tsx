
import { displayPhone } from "@/lib/contactPhone";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { UserCheck } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { CoachColumn } from "../types";
import type { useCoaches } from "../domain/useCoaches";

const columns = [
  { key: "full_name", label: "Name" }, { key: "email", label: "Email" },
  { key: "phone", label: "Phone" }, { key: "classes", label: "Classes" },
  { key: "status", label: "Status" },
] satisfies { key: CoachColumn; label: string }[];

export function CoachesTable({ model }: { model: ReturnType<typeof useCoaches> }) {
  const { list, openDisable, openReactivate } = model;
  const { query, sort, pending, error } = list;
  const visible = list.page?.rows ?? [];
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          aria-label="Search coaches"
          placeholder="Search coaches..."
          value={query.search}
          onChange={event => list.change({ search: event.target.value })}
          className="rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary w-72"
        />
        <TableFilters<CoachColumn>
          columns={columns}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={list.clearAll}
          narrowed={narrowed}
        />
      </div>
      {error ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load coaches. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : (
        <>
          <Table>
            <Thead>
              <Th sort={sort} sortKey="full_name">Name</Th>
              <Th sort={sort} sortKey="email">Email</Th>
              <Th sort={sort} sortKey="phone">Phone</Th>
              <Th sort={sort} sortKey="classes">Classes</Th>
              <Th>Actions</Th>
            </Thead>
            <Tbody>
              {pending ? (
                <Tr>
                  <Td className="text-center text-ink-muted py-8" colSpan={5}>
                    Loading…
                  </Td>
                </Tr>
              ) : visible.length === 0 ? (
                <Tr>
                  <Td className="text-center text-ink-muted py-8" colSpan={5}>
                    {narrowed ? "No matching coaches." : "No coaches yet."}
                  </Td>
                </Tr>
              ) : (
                visible.map((coach) => (
                  <Tr key={coach.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-body font-semibold ${
                            coach.disabled_at
                              ? "bg-status-neutral-bg text-ink-muted"
                              : "bg-selected text-ink-secondary"
                          }`}
                        >
                          {coach.full_name.charAt(0)}
                        </div>
                        <span
                          className={`font-medium ${
                            coach.disabled_at ? "text-ink-muted" : "text-ink"
                          }`}
                        >
                          {coach.full_name}
                        </span>
                        {coach.disabled_at && (
                          <Tag tone="neutral">Disabled</Tag>
                        )}
                      </div>
                    </Td>
                    <Td>{coach.email}</Td>
                    <Td>{displayPhone(coach.phone) || "—"}</Td>
                    <Td>
                      {coach.class_titles.length > 0 ? (
                        <FirstOfMany items={coach.class_titles} about={`classes for ${coach.full_name}`} />
                      ) : (
                        "No classes"
                      )}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        {coach.disabled_at ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openReactivate(coach)}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Reactivate
                          </Button>
                        ) : (
                          <RowMenu>
                            <RowMenuItem destructive onClick={() => openDisable(coach)}>
                              Disable
                            </RowMenuItem>
                          </RowMenu>
                        )}
                      </div>
                    </Td>
                  </Tr>
                ))
              )}
            </Tbody>
          </Table>
          <TablePager offset={query.offset} limit={query.limit} total={list.total}
            pending={pending} disabled={pending} onOffset={list.setOffset} />
        </>
      )}
    </>
  );
}
