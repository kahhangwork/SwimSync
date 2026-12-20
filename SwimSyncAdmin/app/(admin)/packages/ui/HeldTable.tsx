
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { usePurchaseTable } from "../domain/usePurchaseTable";
import { PurchaseControls, PurchasePager } from "./PurchaseControls";
import { Button } from "@/components/Button";
import { CellInfo, NameStack } from "@/components/ui/CellDetails";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import { money } from "../constants";
import { packageDetails, packageStudents, refundState } from "../domain/packageRows";
import type { LiveRefund, Purchase } from "../types";

const DMY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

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
  const rows = pending ? [] : page?.rows ?? [];
  const refunds = new Map<string, LiveRefund>();
  for (const row of rows) if (row.refund) refunds.set(row.id, row.refund);

  return (
    <div className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline font-semibold text-ink">Who holds one</h2>
        <div className="flex flex-wrap items-center gap-2">
          {action}
          <Button variant="outline" disabled={saleDisabled} onClick={() => setSaleModal(true)}>
            Record a sale
          </Button>
        </div>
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
        <Table>
          <Thead>
            <Th sort={heldSort} sortKey="parent_name">Parent</Th>
            <Th sort={heldSort} sortKey="children">Student</Th>
            <Th sort={heldSort} sortKey="name">Package</Th>
            <Th sort={heldSort} sortKey="reference_number">Reference</Th>
            <Th sort={heldSort} sortKey="remaining">Remaining</Th>
            <Th sort={heldSort} sortKey="start_date">Starts</Th>
            <Th sort={heldSort} sortKey="expires_on">Expires</Th>
            <Th sort={heldSort} sortKey="status">Status</Th>
            <Th>&nbsp;</Th>
          </Thead>
          <Tbody>
            {pending ? <Tr><Td colSpan={9}>Loading…</Td></Tr> : rows.map((p) => {
              const expired =
                p.status === "active" &&
                p.expires_on !== null &&
                p.expires_on < todayInSg();
              return (
                <Tr key={p.id}>
                  <Td className="font-medium text-ink">
                    {p.parent_name}
                    <CellInfo about={p.parent_name} lines={packageDetails(p, refunds.get(p.id))} />
                  </Td>
                  <Td>
                    <NameStack names={packageStudents(p)} />
                  </Td>
                  <Td>
                    {p.name}
                    <span className="text-ink-muted">
                      {" "}
                      · {p.category_name ?? "all classes"}
                    </span>
                  </Td>
                  <Td className="tabular-nums">
                    {p.reference_number ?? "—"}
                  </Td>
                  <Td>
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
                  </Td>
                  <Td>
                    {p.carried_over_start
                      ? formatSgStamp(p.carried_over_start, DMY)
                      : p.start_date ? formatSgStamp(p.start_date, DMY) : "—"}
                  </Td>
                  <Td>
                    {p.expires_on ? formatSgStamp(p.expires_on, DMY) : "—"}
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
                  <Td>
                    <div className="flex items-center gap-1.5">
                      {refundState(p, refunds, canEdit) === "can_record" && (
                        <Button variant="outline" size="sm" onClick={() => openRefund(p)} disabled={busy}>
                          Record refund
                        </Button>
                      )}
                      {p.status === "active" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openExtend(p)}
                          disabled={busy}
                        >
                          Extend
                        </Button>
                      )}
                      <RowMenu>
                        {p.status === "active" && canEdit && (
                          <RowMenuItem
                            onClick={() => checkBacklog(p)}
                            disabled={busy || checking !== null}
                          >
                            {checking === p.id ? "Checking…" : "Check marked lessons"}
                          </RowMenuItem>
                        )}
                        {canEdit && openChangeChild && p.student_id && p.status !== "cancelled" && (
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
