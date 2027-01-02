import { Fragment } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { Table, Thead, Th, Tbody, Tr, Td, type TableSort } from "@/components/Table";
import { PackageChip } from "@/components/PackageChip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { Button } from "@/components/ui/Button";
import { CellInfo } from "@/components/ui/CellDetails";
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

const STUDENT_WIDTH = "max-w-[11.5rem] min-[1440px]:max-w-56";
const SHOWN = { parent: 13, reason: 14, invoice: 14 };

function NoteDetail({ text, about, extra, person, className, fits = 0 }: {
  text: string | null;
  about: string;
  extra?: React.ReactNode;
  person?: boolean;
  className: string;
  fits?: number;
}) {
  if (!text) return <>—</>;
  return (
    <span className={`inline-flex items-center align-middle ${className}`}>
      <span className="truncate" title={text}>{person ? <Person name={text} /> : text}</span>
      {(extra || text.length > fits) && <CellInfo about={about} lines={extra ? [text, extra] : [text]} />}
    </span>
  );
}

export function CreditNotesTable({
  readOnly = false,
  sort,
  loading,
  narrowed,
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
  readOnly?: boolean;
  sort: TableSort<CreditNoteRow>;
  loading: boolean;
  narrowed: boolean;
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
  if (!loading && !narrowed && visible.length === 0) return (
    <EmptyState title="No credit notes yet." hint="One appears when a billed lesson is changed to absent or cancelled." />
  );

  return (
    <Table pinned={readOnly ? "first" : "both"} className="[&_:is(th,td):first-child]:!pl-4 [&_td]:px-1.5 [&_th]:px-1.5 2xl:[&_td]:px-2 2xl:[&_th]:px-2">
      <Thead>
        <Th sort={sort} sortKey="reference_number">Reference</Th>
        <Th sort={sort} sortKey="student_name">Student</Th>
        <Th sort={sort} sortKey="parent_name">Parent</Th>
        <Th sort={sort} sortKey="amount" firstDir="desc" className="text-right">Amount</Th>
        <Th sort={sort} sortKey="reason">Reason</Th>
        <Th sort={sort} sortKey="linked_invoice_id">Linked Invoice</Th>
        <Th sort={sort} sortKey="created_at" firstDir="desc">Date</Th>
        <Th sort={sort} sortKey="status">Status</Th>
        <Th>Email</Th>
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
              No credit notes match these filters.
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
            const coverage = covMap.get(cn.student_id);
            const emailDetails = [];
            if (view.pill === "may-have-sent") emailDetails.push(emailPillLabel(view.pill));
            if (view.pill && view.pill !== "sending" && view.blockedReason) {
              emailDetails.push(resendBlockedLabel(view.blockedReason));
            }
            return (
            <Fragment key={cn.id}>
            <Tr>
              <Td className="tabular-nums">
                {cn.reference_number}
              </Td>
              <Td className="font-medium text-ink">
                <NoteDetail
                  text={cn.student_name}
                  about={`student for ${cn.reference_number}`}
                  extra={coverage && <PackageChip coverage={coverage} />}
                  person
                  className={STUDENT_WIDTH}
                />
              </Td>
              <Td>
                <NoteDetail
                  text={cn.parent_name}
                  about={`parent for ${cn.reference_number}`}
                  fits={SHOWN.parent}
                  className="max-w-28 min-[1440px]:max-w-40"
                />
              </Td>
              <Td className="text-right tabular-nums font-semibold text-ink">
                −S${cn.amount.toFixed(2)}
              </Td>
              <Td>
                <NoteDetail
                  text={cn.reason}
                  about={`reason for ${cn.reference_number}`}
                  fits={SHOWN.reason}
                  className="max-w-32 min-[1440px]:max-w-44"
                />
              </Td>
              <Td className="tabular-nums">
                <NoteDetail
                  text={cn.linked_invoice_id}
                  about={`linked invoice for ${cn.reference_number}`}
                  fits={SHOWN.invoice}
                  className="max-w-28"
                />
              </Td>
              <Td>
                {cn.created_at === "—"
                  ? "—"
                  : formatSgStamp(cn.created_at, { day: "numeric", month: "short", year: "numeric" })}
              </Td>
              <Td>
                <StatusBadge status={creditNoteStatusLabel(cn.status)} tone={cn.status === "available" ? "info" : undefined} />
              </Td>
              <Td>
                {view.pill ? (
                  <>
                    <Tag tone={view.pill === "sending" ? "info" : "warning"}>
                      {view.pill === "may-have-sent" ? "Possibly sent" : emailPillLabel(view.pill)}
                    </Tag>
                    <CellInfo about={`email for ${cn.reference_number}`} lines={emailDetails} />
                  </>
                ) : (
                  <Tag tone={view.blockedReason === "already-emailed" ? "success" : "neutral"}>{resendBlockedLabel(view.blockedReason!)}</Tag>
                )}
              </Td>
              <Td>
                {!readOnly && (
                  <RowMenu>
                    {view.canResend && (
                      <RowMenuItem
                        onClick={() => onResend(cn.id, cn.email_state)}
                        disabled={resending.has(cn.id)}
                      >
                        {resending.has(cn.id) ? "Sending…" : view.pill === "may-have-sent"
                          ? emailPillLabel(view.pill)
                          : "Resend"}
                      </RowMenuItem>
                    )}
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
                )}
              </Td>
            </Tr>
            {resendError[cn.id] && (
              <Tr>
                <Td colSpan={10} className="whitespace-normal break-words text-status-danger-text">
                  <div role="alert">{resendError[cn.id]}</div>
                </Td>
              </Tr>
            )}
            {!readOnly && voidView.canVoid && voidOpen === cn.id && (
              <Tr>
                <Td colSpan={10} className="bg-status-danger-bg whitespace-normal break-words">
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
