import { Fragment } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import { Tag } from "@/components/ui/Tag";
import { Button } from "@/components/ui/Button";
import { CellInfo, ClippedText } from "@/components/ui/CellDetails";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { formatSgStamp } from "@/lib/lessonDates";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { creditNoteStatusLabel } from "../domain/creditNoteRows";
import {
  creditNoteEmailView,
  emailPillLabel,
  resendBlockedLabel,
} from "../domain/creditNoteEmailState";
import { creditNoteVoidView, voidConfirmMessage } from "../domain/creditNoteVoidState";
import type { CreditNoteRow, EmailDeliveryState, Viewer } from "../types";

export function CreditNotesTable({
  sort,
  loading,
  visible,
  covMap,
  viewer,
  voidOpen,
  setVoidOpen,
  voidReason,
  setVoidReason,
  voiding,
  voidError,
  onVoid,
  resending,
  resendError,
  onResend,
}: {
  sort: TableSort<CreditNoteRow>;
  loading: boolean;
  visible: CreditNoteRow[];
  covMap: Map<string, StudentCoverage>;
  viewer: Viewer;
  voidOpen: string | null;
  setVoidOpen: (id: string | null) => void;
  voidReason: string;
  setVoidReason: (r: string) => void;
  voiding: Set<string>;
  voidError: Record<string, string>;
  onVoid: (cn: CreditNoteRow) => void;
  resending: Set<string>;
  resendError: Record<string, string>;
  onResend: (id: string, prior: EmailDeliveryState) => void;
}) {
  return (
    <Table>
      <Thead>
        <Th sort={sort} sortKey="reference_number">Reference</Th>
        <Th sort={sort} sortKey="student_name">Student</Th>
        <Th sort={sort} sortKey="parent_name">Parent</Th>
        <Th sort={sort} sortKey="amount" firstDir="desc" className="text-right">Amount</Th>
        <Th sort={sort} sortKey="reason">Reason</Th>
        <Th sort={sort} sortKey="linked_invoice_id">Linked Invoice</Th>
        <Th sort={sort} sortKey="created_at" firstDir="desc">Date</Th>
        <Th sort={sort} sortKey="status">Status</Th>
        <Th>Parent notified</Th>
        <Th>{""}</Th>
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
              No credit notes found.
            </Td>
          </Tr>
        ) : (
          visible.map((cn) => {
            const view = creditNoteEmailView(
              {
                emailState: cn.email_state,
                status: cn.status,
                appliedToInvoiceId: cn.applied_to_invoice_id,
                hasApplications: cn.has_applications,
                tenantId: cn.tenant_id,
              },
              viewer
            );
            const voidView = creditNoteVoidView(
              {
                status: cn.status,
                hasLiveApplications: cn.has_applications,
                tenantId: cn.tenant_id,
              },
              viewer
            );
            return (
            <Fragment key={cn.id}>
            <Tr>
              <Td className="tabular-nums">
                {cn.reference_number}
              </Td>
              <Td className="font-medium text-ink">
                {cn.student_name}
                <span className="ml-1.5">
                  <PackageChip coverage={covMap.get(cn.student_id)} />
                </span>
              </Td>
              <Td>{cn.parent_name}</Td>
              <Td className="text-right tabular-nums font-semibold text-ink">
                −S${cn.amount.toFixed(2)}
              </Td>
              <Td>
                <ClippedText text={cn.reason} max={24} about={`reason for ${cn.reference_number}`} />
              </Td>
              <Td className="tabular-nums">
                {cn.linked_invoice_id
                  ? cn.linked_invoice_id.slice(0, 8) + "…"
                  : "—"}
              </Td>
              <Td>
                {cn.created_at === "—"
                  ? "—"
                  : formatSgStamp(cn.created_at, { day: "numeric", month: "short", year: "numeric" })}
              </Td>
              <Td>
                <StatusBadge status={creditNoteStatusLabel(cn.status)} />
              </Td>
              <Td>
                {view.pill ? (
                  <>
                    <Tag tone={view.pill === "sending" ? "info" : "warning"}>{emailPillLabel(view.pill)}</Tag>
                    {view.pill !== "sending" && view.blockedReason && (
                      <CellInfo
                        about={`email for ${cn.reference_number}`}
                        lines={[resendBlockedLabel(view.blockedReason)]}
                      />
                    )}
                  </>
                ) : (
                  resendBlockedLabel(view.blockedReason!)
                )}
              </Td>
              <Td>
                <div className="flex items-center gap-1.5">
                  {view.canResend && (
                    <Button
                      size="row"
                      variant="secondary"
                      onClick={() => onResend(cn.id, cn.email_state)}
                      disabled={resending.has(cn.id)}
                    >
                      {resending.has(cn.id) ? "Sending…" : "Resend"}
                    </Button>
                  )}
                  <RowMenu>
                    {voidView.canVoid && (
                      <RowMenuItem
                        destructive
                        onClick={() => {
                          setVoidOpen(voidOpen === cn.id ? null : cn.id);
                          setVoidReason("");
                        }}
                      >
                        Void
                      </RowMenuItem>
                    )}
                  </RowMenu>
                </div>
                {resendError[cn.id] && (
                  <div className="mt-0.5 max-w-xs whitespace-normal text-status-danger-text" role="alert">
                    {resendError[cn.id]}
                  </div>
                )}
              </Td>
            </Tr>
            {voidOpen === cn.id && (
              <Tr>
                <Td colSpan={10} className="bg-status-danger-bg">
                      <div className="flex flex-col gap-2 py-1">
                        <p className="text-body text-ink-secondary">
                          {voidConfirmMessage(
                            voidView.isDrawn,
                            cn.amount,
                            cn.reference_number
                          )}
                        </p>
                        <textarea
                          value={voidReason}
                          onChange={(e) => setVoidReason(e.target.value)}
                          placeholder="Reason for voiding (required) — recorded in the audit log"
                          rows={2}
                          className="w-full max-w-xl rounded-card border border-border-strong px-3 py-2 text-body placeholder:text-ink-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary"
                        />
                        <div className="flex gap-2">
                          <Button
                            size="row"
                            variant="destructive"
                            onClick={() => onVoid(cn)}
                            disabled={voiding.has(cn.id)}
                          >
                            {voiding.has(cn.id) ? "Voiding…" : "Confirm void"}
                          </Button>
                          <Button
                            size="row"
                            variant="secondary"
                            onClick={() => {
                              setVoidOpen(null);
                              setVoidReason("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                        {voidError[cn.id] && (
                          <span className="text-status-danger-text">
                            {voidError[cn.id]}
                          </span>
                        )}
                      </div>
                </Td>
              </Tr>
            )}
            </Fragment>
            );
          })
        )}
      </Tbody>
    </Table>
  );
}
