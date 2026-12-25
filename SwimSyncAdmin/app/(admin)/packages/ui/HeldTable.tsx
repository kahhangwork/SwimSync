
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { useLowPackages } from "../domain/useLowPackages";
import { useExtensionHistory } from "../domain/useExtensionHistory";
import { usePurchaseTable } from "../domain/usePurchaseTable";
import { PurchaseControls, PurchasePager } from "./PurchaseControls";
import { Button } from "@/components/Button";
import { CellInfo, NameStack } from "@/components/ui/CellDetails";
import { EmptyState } from "@/components/ui/EmptyState";
import { Meter } from "@/components/ui/Meter";
import { Person } from "@/components/ui/Person";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Tag } from "@/components/ui/Tag";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import { NO_END_DATE } from "@/lib/packageCoverage";
import { money } from "../constants";
import { packageDetails, packageStudents, refundState } from "../domain/packageRows";
import type { EndDateForm } from "../domain/useEndDate";
import type { LiveRefund, Purchase } from "../types";

const DMY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

function ParentDetails({ purchase, refund, history }: { purchase: Purchase; refund?: LiveRefund; history: string[] }) {
  const lines = [
    "Parent · " + purchase.parent_name,
    ...packageStudents(purchase),
    purchase.name + " · " + (purchase.category_name ?? "all classes"),
    purchase.reference_number ?? "—",
    purchase.status === "active"
      ? `${purchase.lessons_remaining} ${purchase.lessons_remaining === 1 ? "lesson" : "lessons"} · ${money(purchase.value_remaining)}`
      : money(purchase.value_remaining),
    ...packageDetails(purchase, refund),
    ...history,
  ];
  return (
    <div className="flex items-center">
      <span className="truncate"><Person name={purchase.parent_name} /></span>
      <CellInfo about={purchase.parent_name} lines={lines} />
    </div>
  );
}

export function HeldTable({
  refreshVersion,
  saleDisabled,
  busy,
  openExtend,
  setCancelling,
  setSaleModal,
  canEdit,
  openRefund,
  openReverse,
  checkBacklog,
  checking,
  openChangeChild,
  endDate,
  action,
}: {
  refreshVersion: number;
  saleDisabled?: boolean;
  busy: boolean;
  openExtend: (p: Purchase) => void;
  setCancelling: (p: Purchase | null) => void;
  setSaleModal: (open: boolean) => void;
  canEdit: boolean;
  openRefund: (p: Purchase) => void;
  openReverse: (p: Purchase, r: LiveRefund) => void;
  checkBacklog: (p: Purchase) => void;
  checking: string | null;
  openChangeChild?: (p: Purchase) => void;
  endDate?: Pick<EndDateForm, "actionFor" | "open">;
  action?: React.ReactNode;
}) {
  const list = usePurchaseTable("held", refreshVersion);
  const { sort: heldSort, pending, error, page } = list;
  const extensionHistory = useExtensionHistory(page?.rows);
  const rows = pending ? [] : page?.rows ?? [];
  const coverage = useLowPackages(page?.rows);
  const refunds = new Map<string, LiveRefund>();
  for (const row of rows) if (row.refund) refunds.set(row.id, row.refund);

  const sell = canEdit && (
    <Button disabled={saleDisabled} onClick={() => setSaleModal(true)}>Record a sale</Button>
  );
  const nobody = !error && !pending && page?.scopeTotal === 0;

  return (
    <div className="mb-8">
      <h2 className="sr-only">Who holds one</h2>
      {!nobody && <PurchaseControls panel="held" list={list} end={canEdit && <>{action}{sell}</>} />}
      {coverage.failed && (
        <p role="alert" className="mb-3 text-body text-status-warning-text">
          Could not check which packages are running low. Reload to try again.
        </p>
      )}
      {error ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load held packages and refunds. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : pending && !list.total ? (
        <p className="text-body text-ink-muted">Loading…</p>
      ) : nobody ? (
        <EmptyState title="Nobody holds a package yet."
          hint="Families who buy one show here, with the lessons they have left." action={sell} />
      ) : page?.total === 0 && !pending ? (
        <p className="text-body text-ink-muted">
          {list.query.search && !Object.keys(list.query.filters).length
            ? <>No held package matches &ldquo;{list.query.search}&rdquo;.</>
            : "No held package matches these filters."}
        </p>
      ) : (
        <Table pinned={canEdit ? "both" : "first"} className={`[&_table]:table-fixed [&_th]:px-1 [&_td]:px-1 [&_:is(th,td):first-child]:pl-4 ${canEdit
          ? "[&_table]:min-w-[996px] [&_th:last-child]:!w-[116px]"
          : "[&_table]:min-w-[882px]"}`}>
          <Thead>
            <Th sort={heldSort} sortKey="parent_name" className="w-[172px] 2xl:w-auto">Parent</Th>
            <Th sort={heldSort} sortKey="children" className="w-auto">Student</Th>
            <Th sort={heldSort} sortKey="name" className="w-[112px] min-[1440px]:w-auto">Package</Th>
            <Th sort={heldSort} sortKey="reference_number" className="w-[104px]">Reference</Th>
            <Th sort={heldSort} sortKey="remaining" className="w-[150px] min-[1440px]:w-[184px]">Remaining</Th>
            <Th sort={heldSort} sortKey="start_date" className="w-[86px]">Starts</Th>
            <Th sort={heldSort} sortKey="expires_on" className="w-[86px]">Expires</Th>
            <Th sort={heldSort} sortKey="status" className="w-[96px]">Status</Th>
            {canEdit && <Th>&nbsp;</Th>}
          </Thead>
          <Tbody>
            {pending ? <Tr><Td colSpan={canEdit ? 9 : 8}>Loading…</Td></Tr> : rows.map((p) => {
              const expired =
                p.status === "active" &&
                p.expires_on !== null &&
                p.expires_on < todayInSg();
              return (
                <Tr key={p.id}>
                  <Td className="font-medium text-ink">
                    <ParentDetails purchase={p} refund={refunds.get(p.id)} history={p.no_expiry ? [] : extensionHistory(p)} />
                  </Td>
                  <Td>
                    <div className="[&>div]:truncate">
                      <NameStack names={packageStudents(p)} />
                    </div>
                  </Td>
                  <Td>
                    <div className="truncate">{p.name}</div>
                  </Td>
                  <Td className="tabular-nums">
                    <div className="truncate">{p.reference_number ?? "—"}</div>
                  </Td>
                  <Td className="tabular-nums">
                    <div className="truncate max-[1439px]:[&_[data-meter]]:w-11">
                      {p.status === "active" ? (
                        <span data-testid="live-remaining" title={`${p.lessons_remaining} of ${p.lesson_count} lessons left`}>
                          <Meter value={p.lessons_remaining} max={p.lesson_count}
                            label={`${p.lessons_remaining} · ${money(p.value_remaining)}`} />
                        </span>
                      ) : (
                        money(p.value_remaining)
                      )}
                    </div>
                  </Td>
                  <Td>
                    {p.carried_over_start
                      ? formatSgStamp(p.carried_over_start, DMY)
                      : p.start_date ? formatSgStamp(p.start_date, DMY) : "—"}
                  </Td>
                  <Td className={expired ? "text-status-danger-text" : undefined}>
                    {p.no_expiry ? NO_END_DATE : p.expires_on ? formatSgStamp(p.expires_on, DMY) : "—"}
                  </Td>
                  <Td>
                    {expired ? (
                      <span title="Past its end date. The Status filter still lists it under Active."><Tag tone="danger">Expired</Tag></span>
                    ) : (
                      <StatusBadge status={p.status.charAt(0).toUpperCase() + p.status.slice(1)} />
                    )}
                    {!expired && coverage.low(p) && <Tag tone="warning" className="ml-1">Low</Tag>}
                  </Td>
                  {canEdit && (
                    <Td>
                      <div className="flex items-center justify-end gap-1">
                        {refundState(p, refunds, canEdit) === "can_record" && (
                          <Button variant="outline" size="sm" className="px-2" onClick={() => openRefund(p)} disabled={busy}>
                            Record refund
                          </Button>
                        )}
                        {p.status === "active" && !p.no_expiry && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openExtend(p)}
                            disabled={busy || checking !== null}
                          >
                            Extend
                          </Button>
                        )}
                        <RowMenu>
                          {p.status === "active" && (
                            <RowMenuItem
                              onClick={() => checkBacklog(p)}
                              disabled={busy || checking !== null}
                            >
                              {checking === p.id ? "Checking…" : "Check marked lessons"}
                            </RowMenuItem>
                          )}
                          {openChangeChild && p.student_id && p.status !== "cancelled" && (
                            <RowMenuItem onClick={() => openChangeChild(p)} disabled={busy}>
                              Change child
                            </RowMenuItem>
                          )}
                          {endDate?.actionFor(p) && (
                            <RowMenuItem onClick={() => endDate.open(p)} disabled={busy || checking !== null}>
                              {endDate.actionFor(p)}
                            </RowMenuItem>
                          )}
                          {refundState(p, refunds, canEdit) === "recorded" && (
                            <RowMenuItem
                              destructive
                              onClick={() => openReverse(p, refunds.get(p.id)!)}
                              disabled={busy}
                            >
                              Reverse refund
                            </RowMenuItem>
                          )}
                          {p.status === "active" && (
                            <RowMenuItem destructive onClick={() => setCancelling(p)} disabled={busy}>
                              Cancel
                            </RowMenuItem>
                          )}
                        </RowMenu>
                      </div>
                    </Td>
                  )}
                </Tr>
              );
            })}
          </Tbody>
        </Table>
      )}
      {!error && <PurchasePager list={list} />}
    </div>
  );
}
