"use client";

import { useState } from "react";
import { Link as LinkIcon, MessageCircle } from "lucide-react";
import { formatSgStamp } from "@/lib/lessonDates";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,
  type TableSort,
} from "@/components/Table";
import { Button } from "@/components/Button";
import { NotReceivedOn } from "@/components/NotReceived";
import { CellInfo, NameStack } from "@/components/ui/CellDetails";
import { Person } from "@/components/ui/Person";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { dayMonthLabel, invoiceTag } from "@/lib/invoiceTag";
import { DMY } from "../constants";
import type { InvoiceRow } from "../types";
import { formatBillingMonth, invoiceDetails } from "../domain/invoiceRows";
import { mainAction } from "../domain/invoiceAction";
import { InvoicePaidModal } from "./InvoicePaidModal";

const chatNote = (inv: InvoiceRow) =>
  inv.reminded_at ? `Chat opened ${formatSgStamp(inv.reminded_at, DMY)}` : "Open a pre-filled WhatsApp chat";

type MainProps = { inv: InvoiceRow; saving: boolean; onMarkPaid: (id: string) => void; onWhatsApp: (inv: InvoiceRow) => void };

function MainButton({ inv, saving, onMarkPaid, onWhatsApp }: MainProps) {
  const action = mainAction(inv);
  if (saving) return <Button size="sm" variant="outline" disabled>Saving…</Button>;
  if (action === "remind") {
    return <Button size="sm" variant="outline" title={chatNote(inv)} onClick={() => onWhatsApp(inv)}>Send reminder</Button>;
  }
  return (
    <Button size="sm" variant="outline" onClick={() => onMarkPaid(inv.id)}>
      {action === "confirm" ? "Confirm payment" : "Mark paid"}
    </Button>
  );
}

export function InvoiceTable({
  loading,
  loadError,
  visible,
  sort,
  markingPaid,
  payErrors,
  copiedLink,
  canChangeDue,
  onNotReceived,
  onMarkPaid,
  onWhatsApp,
  onCopyLink,
  onChangeDue,
}: {
  loading: boolean;
  loadError: string | null;
  visible: InvoiceRow[];
  sort: TableSort<InvoiceRow>;
  markingPaid: ReadonlySet<string>;
  payErrors: ReadonlyMap<string, string>;
  copiedLink: string | null;
  canChangeDue: boolean;
  onNotReceived?: (inv: InvoiceRow) => void;
  onMarkPaid: (id: string) => void;
  onWhatsApp: (inv: InvoiceRow) => void;
  onCopyLink: (inv: InvoiceRow) => void;
  onChangeDue: (inv: InvoiceRow) => void;
}) {
  const [askingId, setAskingId] = useState<string | null>(null);
  if (loadError) {
    return (
      <div role="alert" className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
        Could not load the invoices: {loadError}
      </div>
    );
  }

  return (
    <>
      <Table pinned="both" className="[&_:is(th,td)]:px-2 [&_:is(th,td):first-child]:!pl-4">
        <Thead>
          <Th sort={sort} sortKey="parent_name">Parent</Th>
          <Th sort={sort} sortKey="student_names">Student</Th>
          <Th sort={sort} sortKey="billing_month" firstDir="desc">Month</Th>
          <Th sort={sort} sortKey="gross_amount" firstDir="desc" className="text-right">Gross</Th>
          <Th sort={sort} sortKey="package_applied" firstDir="desc" className="text-right">Package</Th>
          <Th sort={sort} sortKey="credit_applied" firstDir="desc" className="text-right">Credit</Th>
          <Th sort={sort} sortKey="net_amount" firstDir="desc" className="text-right">Net</Th>
          <Th sort={sort} sortKey="due_date">Due</Th>
          <Th sort={sort} sortKey="status">Status</Th>
          <Th>Action</Th>
        </Thead>
        <Tbody>
          {loading ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={10}>
                Loading…
              </Td>
            </Tr>
          ) : visible.length === 0 ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={10}>
                No invoices found.
              </Td>
            </Tr>
          ) : (
            visible.map((inv) => (
              <Tr key={inv.id} className={mainAction(inv) === "confirm" ? "[&>td]:!bg-status-info-bg" : undefined}>
                <Td className="font-medium text-ink"><Person name={inv.parent_name} /></Td>
                <Td>
                  <NameStack names={inv.student_name_list} />
                </Td>
                <Td>{formatBillingMonth(inv.billing_month)}</Td>
                <Td className="text-right tabular-nums text-ink">
                  S${inv.gross_amount.toFixed(2)}
                  {inv.referral_discount > 0 && (
                    <CellInfo about={`gross for ${inv.parent_name}`} lines={[`Referral discount: −S$${inv.referral_discount.toFixed(2)}`]} />
                  )}
                </Td>
                <Td className="text-right tabular-nums">
                  {inv.package_applied > 0
                    ? `−S$${inv.package_applied.toFixed(2)}`
                    : "—"}
                </Td>
                <Td className="text-right tabular-nums">
                  {inv.credit_applied > 0
                    ? `−S$${inv.credit_applied.toFixed(2)}`
                    : "—"}
                </Td>
                <Td className="text-right tabular-nums font-semibold text-ink">
                  S${inv.net_amount.toFixed(2)}
                </Td>
                <Td className="tabular-nums">
                  {dayMonthLabel(inv.due_date)}
                </Td>
                <Td>
                  <StatusBadge status={invoiceTag(inv)} />
                  <CellInfo about={inv.parent_name} lines={invoiceDetails(inv)} />
                  {inv.status === "outstanding" && <NotReceivedOn at={inv.not_received_at} />}
                </Td>
                <Td>
                  {inv.status === "outstanding" ? (
                    <div className="flex items-center gap-1.5">
                      <MainButton inv={inv} saving={markingPaid.has(inv.id)} onMarkPaid={setAskingId} onWhatsApp={onWhatsApp} />
                      {onNotReceived && mainAction(inv) === "confirm" && (
                        <Button size="sm" variant="outline" disabled={markingPaid.has(inv.id)} onClick={() => onNotReceived(inv)}>Not received</Button>
                      )}
                      <RowMenu>
                        {mainAction(inv) === "remind" ? (
                          <RowMenuItem disabled={markingPaid.has(inv.id)} onClick={() => setAskingId(inv.id)}>Mark paid</RowMenuItem>
                        ) : inv.wa_number ? (
                          <RowMenuItem onClick={() => onWhatsApp(inv)} title={chatNote(inv)}>
                            <span className="inline-flex items-center gap-1.5">
                              <MessageCircle className="h-3.5 w-3.5" />
                              WhatsApp
                            </span>
                          </RowMenuItem>
                        ) : (
                          <RowMenuItem disabled title="This parent has no usable phone number">
                            WhatsApp — no number
                          </RowMenuItem>
                        )}
                        <RowMenuItem title="Copy the invoice's payment link" onClick={() => onCopyLink(inv)}>
                          <span className="inline-flex items-center gap-1.5">
                            <LinkIcon className="h-3.5 w-3.5" />
                            Copy link
                          </span>
                        </RowMenuItem>
                        {canChangeDue && (
                          <RowMenuItem onClick={() => onChangeDue(inv)}>
                            Change due date
                          </RowMenuItem>
                        )}
                      </RowMenu>
                      {copiedLink === inv.id && (
                        <span className="text-status-success-text" role="status">
                          link copied
                        </span>
                      )}
                    </div>
                  ) : "—"}
                  {payErrors.has(inv.id) && (
                    <div className="mt-0.5 max-w-xs whitespace-normal text-status-danger-text" role="alert">
                      {payErrors.get(inv.id)}
                    </div>
                  )}
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <InvoicePaidModal
        inv={visible.find((inv) => inv.id === askingId && inv.status === "outstanding")}
        loading={loading}
        onClose={() => setAskingId(null)}
        onMarkPaid={onMarkPaid}
      />
    </>
  );
}
