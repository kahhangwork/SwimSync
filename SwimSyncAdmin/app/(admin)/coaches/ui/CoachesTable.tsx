
import { displayPhone } from "@/lib/contactPhone";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { UserCheck } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { CoachColumn, Rate } from "../types";
import type { useCoaches } from "../domain/useCoaches";
import type { useCoachRates } from "../domain/useCoachRates";
import { noRateLabel, rateFromLabel, rateTerms } from "../domain/coachRates";

const columns = [
  { key: "full_name", label: "Name" }, { key: "email", label: "Email" },
  { key: "phone", label: "Phone" }, { key: "classes", label: "Classes" },
  { key: "status", label: "Status" },
] satisfies { key: CoachColumn; label: string }[];

function RateCell({ rate, next, none }: { rate: Rate | null; next: Rate[]; none: string }) {
  return (
    <>
      <span>{rate ? rateTerms(rate) : none}</span>
      {next.map((r) => (
        <span key={r.effective_from} className="block text-ink-muted">
          {`${rateTerms(r)} from ${rateFromLabel(r.effective_from)}`}
        </span>
      ))}
    </>
  );
}

export function CoachesTable({ model, pay }: {
  model: ReturnType<typeof useCoaches>;
  pay: ReturnType<typeof useCoachRates>;
}) {
  const { canView } = pay;
  const span = canView ? 8 : 5;
  const unread = pay.failed ? "Unavailable" : "Loading…";
  const { list, openDisable, openReactivate } = model;
  const { query, sort, pending, error } = list;
  const visible = (list.page?.rows ?? []).map(coach => ({ coach, rates: pay.ratesOf(coach.id) }));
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
      {pay.message && !pay.rateFor && (
        <p role="status" className="mb-3 rounded-card bg-status-info-bg px-3 py-2 text-body text-status-info-text">
          {pay.message}
        </p>
      )}
      {error ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load coaches. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : (
        <>
          {pay.failed && (
            <div role="alert" className="mb-3 text-body text-status-danger-text">
              Could not load pay rates. <Button variant="ghost" onClick={() => pay.reload()}>Retry</Button>
            </div>
          )}
          <Table>
            <Thead>
              <Th sort={sort} sortKey="full_name">Name</Th>
              <Th sort={sort} sortKey="email">Email</Th>
              <Th sort={sort} sortKey="phone">Phone</Th>
              <Th sort={sort} sortKey="classes">Classes</Th>
              {canView && <Th>Current rate</Th>}
              {canView && <Th>In effect from</Th>}
              {canView && <Th>Shadow rate</Th>}
              <Th>Actions</Th>
            </Thead>
            <Tbody>
              {pending ? (
                <Tr>
                  <Td className="text-center text-ink-muted py-8" colSpan={span}>
                    Loading…
                  </Td>
                </Tr>
              ) : visible.length === 0 ? (
                <Tr>
                  <Td className="text-center text-ink-muted py-8" colSpan={span}>
                    {narrowed ? "No matching coaches." : "No coaches yet."}
                  </Td>
                </Tr>
              ) : (
                visible.map(({ coach, rates }) => (
                  <Tr key={coach.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <span className="font-medium text-ink">
                          <Person name={coach.full_name} muted={!!coach.disabled_at} />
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
                    {canView && <Td>{rates ? <RateCell rate={rates.rate} next={rates.nextRates} none={noRateLabel(rates)} /> : unread}</Td>}
                    {canView && <Td>{rates ? rateFromLabel(rates.rate?.effective_from) : unread}</Td>}
                    {canView && <Td>{rates ? <RateCell rate={rates.shadowRate} next={rates.nextShadowRates} none="—" /> : unread}</Td>}
                    <Td>
                      <div className="flex items-center gap-1">
                        {coach.disabled_at && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openReactivate(coach)}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Reactivate
                          </Button>
                        )}
                        <RowMenu>
                          {pay.canEdit && rates && (
                            <RowMenuItem onClick={() => pay.openRate(coach)}>
                              {rates.rate || rates.nextRates.length ? "Change rate" : "Set a rate"}
                            </RowMenuItem>
                          )}
                          {!coach.disabled_at && (
                            <RowMenuItem destructive onClick={() => openDisable(coach)}>
                              Disable
                            </RowMenuItem>
                          )}
                        </RowMenu>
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
