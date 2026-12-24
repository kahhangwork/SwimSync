
import { useLayoutEffect, useRef } from "react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { usePurchaseTable } from "../domain/usePurchaseTable";
import { PurchaseControls, PurchasePager } from "./PurchaseControls";
import { Button } from "@/components/Button";
import { NotReceivedOn } from "@/components/NotReceived";
import { CellInfo, NameStack } from "@/components/ui/CellDetails";
import { InfoTip } from "@/components/ui/InfoTip";
import { Person } from "@/components/ui/Person";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Tag } from "@/components/ui/Tag";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY, money } from "../constants";
import { packageDetails, packageStudents } from "../domain/packageRows";
import type { Purchase } from "../types";

const FEW = 5;

export function PendingPanel({
  refreshVersion,
  busy,
  setConfirming,
  openNotReceived,
  setCancelling,
  canEdit,
  openChangeChild,
}: {
  refreshVersion: number;
  busy: boolean;
  setConfirming: (p: Purchase | null) => void;
  openNotReceived: (p: Purchase) => void;
  setCancelling: (p: Purchase | null) => void;
  canEdit: boolean;
  openChangeChild?: (p: Purchase) => void;
}) {
  const list = usePurchaseTable("pending", refreshVersion);
  const { sort: pendingSort, page, pending, error, showSuperseded } = list;
  const narrowed = showSuperseded || !!list.query.search || Object.keys(list.query.filters).length > 0;
  const replaced = "cancelled — a newer request replaced it";
  const previous = useRef(page?.summary);
  useLayoutEffect(() => {
    if (page?.summary) previous.current = page.summary;
  }, [page]);
  const summary = page?.summary ?? (pending ? previous.current : undefined);
  if (!error && !summary?.pending && !summary?.superseded) return null;

  return (
    <div className="mb-8 overflow-hidden rounded-card border border-status-info-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-status-info-border bg-status-info-bg px-4 py-2.5">
        <div className="flex items-center">
          <h2 className="text-headline font-semibold text-status-info-text">
            Waiting for you to confirm payment{summary && ` (${summary.pending})`}
          </h2>
          {canEdit && (
            <InfoTip about="confirming a payment" text="Confirm once the parent’s PayNow transfer is in your account. Confirming starts the validity period." />
          )}
        </div>
        {(showSuperseded || !!summary?.superseded) && (
          <button
            aria-disabled={pending}
            onClick={() => { if (!pending) list.toggleSuperseded(); }}
            className="text-body font-medium text-status-info-text underline underline-offset-2"
          >
            {showSuperseded ? "Hide" : "Show"} superseded{summary && ` (${summary.superseded})`}
          </button>
        )}
      </div>
      {(narrowed || (summary?.pending ?? 0) > FEW) && (
        <div className="px-4 pt-3"><PurchaseControls panel="pending" list={list} /></div>
      )}
      {error ? (
        <div role="alert" className="px-4 py-3 text-body text-status-danger-text">
          Could not load pending packages. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : (
        <Table className="rounded-none border-0">
          <Thead>
            <Th sort={pendingSort} sortKey="parent_name">Parent</Th>
            <Th sort={pendingSort} sortKey="children">Student</Th>
            <Th sort={pendingSort} sortKey="name">Package</Th>
            <Th sort={pendingSort} sortKey="reference_number">Reference</Th>
            <Th sort={pendingSort} sortKey="total_value" firstDir="desc" className="text-right">Price</Th>
            <Th sort={pendingSort} sortKey="requested_at">Requested</Th>
            {canEdit && <Th>&nbsp;</Th>}
          </Thead>
          <Tbody>
            {pending ? <Tr><Td colSpan={canEdit ? 7 : 6}>Loading…</Td></Tr>
              : !page?.total ? <Tr><Td colSpan={canEdit ? 7 : 6}>No matching requests.</Td></Tr>
              : page.rows.map((p) => p.status === "pending" ? (
              <Tr key={p.id} className={p.paid_claimed_at ? "[&>td]:!bg-status-info-bg" : undefined}>
                <Td className="font-medium text-ink">
                  <Person name={p.parent_name} />
                  <CellInfo about={p.parent_name} lines={packageDetails(p, undefined)} />
                  {p.offered_by && (
                    <Tag tone="neutral" className="ml-2">
                      Offer
                    </Tag>
                  )}
                  {p.paid_claimed_at && (
                    <Tag tone="info" className="ml-1">
                      Claimed
                    </Tag>
                  )}
                  <NotReceivedOn at={p.not_received_at} />
                </Td>
                <Td>
                  <NameStack names={packageStudents(p)} />
                </Td>
                <Td>
                  {p.name}
                  <span className="text-ink-muted">
                    {" "}
                    · {p.lesson_count} × {money(p.rate_per_lesson)}
                  </span>
                </Td>
                <Td className="tabular-nums">
                  {p.reference_number ?? "—"}
                </Td>
                <Td className="text-right tabular-nums text-ink">
                  {money(p.amount_payable)}
                  {p.discount_amount > 0 && (
                    <span className="ml-1 text-ink-muted">
                      −{money(p.discount_amount)}
                    </span>
                  )}
                </Td>
                <Td>
                  {formatSgStamp(p.requested_at, DMY)}
                </Td>
                {canEdit && (
                  <Td>
                    <div className="flex items-center gap-1.5">
                      <Button variant="outline" size="sm" onClick={() => setConfirming(p)} disabled={busy}>
                        Payment received
                      </Button>
                      {p.paid_claimed_at && (
                        <Button variant="outline" size="sm" onClick={() => openNotReceived(p)} disabled={busy}>
                          Not received
                        </Button>
                      )}
                      <RowMenu>
                        {openChangeChild && p.student_id && (
                          <RowMenuItem onClick={() => openChangeChild(p)} disabled={busy}>
                            Change child
                          </RowMenuItem>
                        )}
                        <RowMenuItem destructive onClick={() => setCancelling(p)} disabled={busy}>
                          Decline
                        </RowMenuItem>
                      </RowMenu>
                    </div>
                  </Td>
                )}
              </Tr>
            ) : (
                <Tr key={p.id} className="opacity-60">
                  <Td className="font-medium">
                    <Person name={p.parent_name} muted />
                    <Tag tone="neutral" className="ml-2">
                      Superseded
                    </Tag>
                    {!canEdit && <span className="ml-2 text-ink-muted">{replaced}</span>}
                  </Td>
                  <Td>
                    <NameStack names={packageStudents(p)} />
                  </Td>
                  <Td>
                    {p.name}
                    <span className="text-ink-muted">
                      {" "}
                      · {p.lesson_count} × {money(p.rate_per_lesson)}
                    </span>
                  </Td>
                  <Td className="tabular-nums">
                    {p.reference_number ?? "—"}
                  </Td>
                  <Td className="text-right tabular-nums">{money(p.total_value)}</Td>
                  <Td>
                    {formatSgStamp(p.requested_at, DMY)}
                  </Td>
                  {canEdit && <Td>{replaced}</Td>}
                </Tr>
              ))}
          </Tbody>
        </Table>
      )}
      {!error && <div className="px-4 empty:hidden"><PurchasePager list={list} /></div>}
    </div>
  );
}
