
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { useExtensionHistory } from "../domain/useExtensionHistory";
import { usePurchaseTable } from "../domain/usePurchaseTable";
import { PurchaseControls, PurchasePager } from "./PurchaseControls";
import { Button } from "@/components/Button";
import { CellInfo, NameStack } from "@/components/ui/CellDetails";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import { NO_END_DATE } from "@/lib/packageCoverage";
import { money } from "../constants";
import { packageDetails, packageStudents, refundState } from "../domain/packageRows";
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
      <span className="truncate">{purchase.parent_name}</span>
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
  action?: React.ReactNode;
}) {
  const list = usePurchaseTable("held", refreshVersion);
  const { sort: heldSort, pending, error, page } = list;
  const extensionHistory = useExtensionHistory(page?.rows);
  const rows = pending ? [] : page?.rows ?? [];
  const refunds = new Map<string, LiveRefund>();
  for (const row of rows) if (row.refund) refunds.set(row.id, row.refund);

  return (
    <div className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline font-semibold text-ink">Who holds one</h2>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {action}
            <Button variant="outline" disabled={saleDisabled} onClick={() => setSaleModal(true)}>
              Record a sale
            </Button>
          </div>
        )}
      </div>
      <PurchaseControls panel="held" list={list} />
      {error ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load held packages and refunds. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : pending && !list.total ? (
        <p className="text-body text-ink-muted">Loading…</p>
      ) : page?.scopeTotal === 0 && !pending ? (
        <p className="text-body text-ink-muted">Nobody holds a package yet.</p>
      ) : page?.total === 0 && !pending ? (
        <p className="text-body text-ink-muted">
          {list.query.search && !Object.keys(list.query.filters).length
            ? <>No held package matches &ldquo;{list.query.search}&rdquo;.</>
            : "No held package matches these filters."}
        </p>
      ) : (
        <Table className={`[&_table]:table-fixed [&_th]:px-1 [&_td]:px-1 ${canEdit
          ? "[&_table]:min-w-[960px] [&_th:last-child]:!w-[116px]"
          : "[&_table]:min-w-[844px] [&_th:last-child]:!w-[84px]"}`}>
          <Thead>
            <Th sort={heldSort} sortKey="parent_name" className="w-auto">Parent</Th>
            <Th sort={heldSort} sortKey="children" className="w-auto">Student</Th>
            <Th sort={heldSort} sortKey="name" className="w-auto">Package</Th>
            <Th sort={heldSort} sortKey="reference_number" className="w-[120px]">Reference</Th>
            <Th sort={heldSort} sortKey="remaining" className="w-[156px] text-right">Remaining</Th>
            <Th sort={heldSort} sortKey="start_date" className="w-[96px]">Starts</Th>
            <Th sort={heldSort} sortKey="expires_on" className="w-[146px]">Expires</Th>
            <Th sort={heldSort} sortKey="status" className="w-[84px]">Status</Th>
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
                    <div className="truncate">
                      {p.name}
                      <span className="text-ink-muted"> · {p.category_name ?? "all classes"}</span>
                    </div>
                  </Td>
                  <Td className="tabular-nums">
                    <div className="truncate">{p.reference_number ?? "—"}</div>
                  </Td>
                  <Td className="text-right tabular-nums">
                    <div className="truncate">
                      {p.status === "active" ? (
                        <span
                          className="font-medium text-ink"
                          data-testid="live-remaining"
                        >
                          {p.lessons_remaining} lesson
                          {p.lessons_remaining === 1 ? "" : "s"}
                          <span className="font-normal text-ink-muted">
                            {" "}
                            · {money(p.value_remaining)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-ink-muted">
                          {money(p.value_remaining)}
                        </span>
                      )}
                    </div>
                  </Td>
                  <Td>
                    {p.carried_over_start
                      ? formatSgStamp(p.carried_over_start, DMY)
                      : p.start_date ? formatSgStamp(p.start_date, DMY) : "—"}
                  </Td>
                  <Td>
                    {p.no_expiry ? NO_END_DATE : p.expires_on ? formatSgStamp(p.expires_on, DMY) : "—"}
                    {expired && (
                      <span className="ml-1 text-status-danger-text">
                        expired
                      </span>
                    )}
                  </Td>
                  <Td>
                    <StatusBadge
                      status={
                        p.status.charAt(0).toUpperCase() + p.status.slice(1)
                      }
                    />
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
