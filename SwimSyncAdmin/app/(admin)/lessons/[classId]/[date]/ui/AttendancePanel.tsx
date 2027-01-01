import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { Th } from "@/components/Table";
import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import { formatCount } from "@/lib/calendarLessons";
import { cn } from "@/lib/utils";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import Link from "next/link";
import { STATUS_LABEL, SET_ALL_OPTIONS, rowEditable, type DbStatus } from "../domain/lessonMarking";
import type { LessonDetail } from "../domain/useLessonDetail";
import type { AttendanceSaveState } from "../domain/useAttendanceSave";
import type { AbsenceNoticesState } from "../domain/useAbsenceNotices";
import type { GuestBookingState } from "../domain/useGuestBooking";
import type { ClassInfo, RosterRow } from "../types";
import { formatSgMoment } from "@/lib/sgMoment";
import { CellInfo } from "@/components/ui/CellDetails";
import { ParentInformed } from "@/components/ui/ParentInformed";
import type { MissedLessonsState } from "../domain/useMissedLessons";
import { MissedLessonActions, MissedLessonTag } from "./MissedLessonActions";
import { StatusButtons } from "./StatusButtons";
import { ReviewHistory } from "./ReviewHistory";

export function AttendancePanel({ cls, ld, sv, gb, an, ml }: { cls: ClassInfo; ld: LessonDetail; sv: AttendanceSaveState; gb: GuestBookingState; an: AbsenceNoticesState; ml: MissedLessonsState }) {
  const { roster, notices, base, draft, setDraft, cancelled, isFuture, markability, newRowsAllowed, full, enrolledCount, guestCount, dirty } = ld;
  const { saving, saveMsg, requestSave, setAll } = sv;
  const { cancelBooking } = gb;
  const { table } = ld;
  const shown = new Set(table.visible.map(row => row.studentId));
  const toSave = roster.some(row => (draft[row.studentId] ?? null) !== row.prev);
  const filled = (r: RosterRow) => r.prev === null && base[r.studentId] === "absent" && draft[r.studentId] === "absent";
  const hidden = roster.filter(row => !shown.has(row.studentId) && (draft[row.studentId] ?? null) !== row.prev).length;
  const countText = formatCount(enrolledCount, guestCount, cls.capacity);

  return (
    <section className="lg:col-span-2 rounded-card border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <h2 className="text-headline font-semibold text-ink">Attendance</h2>
        <InfoTip about="attendance rules" text="The same rules apply as in the coach app. You cannot override date, weekday, capacity or credit-note limits. Lesson Coaches rules apply to substitutes and shadows." />
        <span data-testid="lesson-count" className={cn("rounded-tag border border-status-neutral-border bg-status-neutral-bg px-1.5 py-0.5 text-label font-semibold tabular-nums text-status-neutral-text", full && "border-status-warning-border bg-status-warning-bg text-status-warning-text")} title="enrolled + guests / max">
          {countText}
          {full && " · FULL"}
        </span>
        {!cls.is_active && <Tag tone="neutral">Retired class</Tag>}
        {ml.history && <ReviewHistory history={ml.history} labels={table.labels} />}
        <div className="ml-auto flex items-center gap-2">
          <label className="text-label text-ink-muted">Set all</label>
          <select
            aria-label="Set all to"
            className="rounded-control border border-border-strong bg-surface px-2 py-1 text-label"
            value=""
            disabled={table.narrowed || saving || isFuture || roster.length === 0 || !!cancelled}
            onChange={(e) => {
              if (e.target.value) setAll(e.target.value as DbStatus);
            }}
          >
            <option value="">Set all to…</option>
            {SET_ALL_OPTIONS.filter((s) => !ml.enabled || s !== "holiday").map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {ml.enabled && (
        <p className="px-4 pt-3 text-body text-ink-secondary">
          {dirty || saving || ml.busy || ml.asking
            ? "Save or undo your changes before reviewing a holiday."
            : <>For a whole day, check with the staff who marked attendance, then open <Link href="/holidays" className="text-primary underline">Holidays</Link>.</>}
        </p>
      )}

      {markability && !markability.ok && (
        <div data-testid="markability" className={cn("mx-4 mt-3 rounded-control px-3 py-2 text-body", isFuture ? "bg-status-info-bg text-status-info-text" : "bg-status-warning-bg text-status-warning-text")}>
          <span className="font-semibold">{markability.title}.</span> {markability.detail}
          {!isFuture && roster.some((r) => r.prev !== null) && (
            <span> Rows that already have a mark can still be corrected.</span>
          )}
        </div>
      )}

      {roster.length > 0 && (
        <div className="space-y-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <input aria-label="Search roster" placeholder="Search roster" value={table.search}
              onChange={event => table.onSearch(event.target.value)}
              className="w-56 max-w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body focus:outline-none focus:ring-2 focus:ring-primary" />
            <TableFilters columns={[{ key: "studentId", label: "Student" }, { key: "status", label: "Status" }]}
              {...table.filterProps} />
            {table.narrowed && <span className="text-body text-ink-secondary">Showing {table.total} of {roster.length}</span>}
          </div>
          <p className="text-label text-ink-muted">
            Search, filters and sorting use saved marks. {table.narrowed
              ? "Clear filters to use Set all."
              : roster.length > table.pager.limit ? "Set all applies to every page." : null}
          </p>
        </div>
      )}

      {roster.length === 0 ? (
        <p className="px-4 py-6 text-body text-ink-muted">Nobody is expected at this lesson — no enrolled children on this date and no guests booked.</p>
      ) : !table.visible.length ? (
        <p className="px-4 py-6 text-body text-ink-muted">No matching students.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead>
              <tr className="text-left text-label uppercase tracking-wide text-ink-muted">
                <Th sort={table.sort} sortKey="studentId">Student</Th>
                <Th sort={table.sort} sortKey="status">Status</Th>
                <th className="px-4 py-2 text-right"></th>
              </tr>
            </thead>
            <tbody>
              {table.visible.map((r) => {
                const editable = !cancelled && !isFuture && rowEditable(r.prev !== null, newRowsAllowed);
                const changed = (draft[r.studentId] ?? null) !== base[r.studentId];
                const notice = notices.get(r.studentId);
                const name = table.labels.get(r.studentId) ?? r.name;
                const tellable = an.canRecord && r.prev === null && !cancelled;
                const holiday = ml.enabled && r.prev === "holiday";
                const correctable = ml.canCorrect && r.prev !== null && editable && !changed;
                return (
                  <tr key={r.studentId} data-testid="roster-row" data-student={r.studentId} className={cn("border-t border-border", notice && "bg-status-info-bg", changed && "bg-status-warning-bg")}>
                    <td className="px-4 py-2">
                      <span className="mr-2 font-medium text-ink">{table.labels.get(r.studentId) ?? r.name}</span>
                      {r.kind !== "enrolled" && (
                        <Tag tone="info" className="mr-2">
                          {r.kind === "trial" ? "Trial" : "Make-up"}
                        </Tag>
                      )}
                      {notice && <ParentInformed receivedAt={notice.received_at} className="mr-2" />}
                      <MissedLessonTag row={r} ml={ml} />
                      {r.marked && (
                        <CellInfo about={`mark for ${name}`} lines={[`First marked ${formatSgMoment(r.marked.at)}`, r.marked.by && `Last saved by ${r.marked.by}`].filter(Boolean)} />
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {holiday ? <Tag tone="neutral">Public holiday</Tag> : <StatusButtons
                        reviewHolidays={ml.enabled}
                        name={table.labels.get(r.studentId) ?? r.name}
                        kind={r.kind}
                        value={draft[r.studentId] ?? null}
                        disabled={saving || !editable}
                        onChange={(next) => setDraft((d) => ({ ...d, [r.studentId]: next }))}
                      />}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {changed && (
                        <button type="button" disabled={saving}
                          aria-label={`Undo mark for ${table.labels.get(r.studentId) ?? r.name}`}
                          className="mr-2 text-primary hover:underline disabled:opacity-50"
                          onClick={() => setDraft(({ [r.studentId]: _, ...rest }) => rest)}>
                          Undo
                        </button>
                      )}
                      {tellable && !notice && (
                        <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={saving} aria-label={`Parent informed: ${name}`} onClick={() => an.recordNotice(r)}>
                          Parent informed
                        </Button>
                      )}
                      {notice && !changed && !cancelled && an.canWithdraw(r) && (
                        <Button size="sm" variant="outline" disabled={saving || an.noticeBusy}
                          aria-label={`${ml.enabled ? "Withdraw school notice" : "Undo parent informed"}: ${name}`} onClick={() => an.undoNotice(r)}>
                          {ml.enabled ? "Withdraw school notice" : "Undo"}
                        </Button>
                      )}
                      {!changed && <MissedLessonActions row={r} name={name} cancelled={!!cancelled} disabled={saving || dirty} ml={ml} />}
                      {correctable && (holiday ? (
                        <Button size="sm" variant="outline" aria-label={`Correct holiday: ${name}`}
                          disabled={saving || dirty} onClick={() => ml.ask("correct", r)}>Correct holiday</Button>
                      ) : (
                        <RowMenu label={`More actions for ${name}`}>
                          <RowMenuItem disabled={saving || dirty} onClick={() => ml.ask("correct", r)}>Change to public holiday</RowMenuItem>
                        </RowMenu>
                      ))}
                      {r.bookingId && (
                        <button type="button" disabled={saving || dirty} onClick={() => cancelBooking(r)} className="ml-2 text-status-danger-text hover:underline disabled:opacity-50">
                          Cancel booking
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <TablePager {...table.pager} />
      {dirty && roster.some(row => row.bookingId) && (
        <p className="px-4 py-2 text-body text-ink-secondary">Save or undo your marks before cancelling a booking.</p>
      )}
      {dirty && ml.waivers && (
        <p className="px-4 py-2 text-body text-ink-secondary">Save or undo your marks before changing a waiver.</p>
      )}
      {dirty && !ml.enabled && ml.charging && (
        <p className="px-4 py-2 text-body text-ink-secondary">Save or undo your marks before entering a message time or undoing a charge.</p>
      )}
      {hidden > 0 && (
        <p role="status" className="px-4 py-2 text-body text-status-warning-text">
          Save attendance includes {hidden} hidden {hidden === 1 ? "change" : "changes"}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
        <Button onClick={requestSave} disabled={saving || !toSave || isFuture || !!cancelled} data-testid="save-attendance">
          {saving ? "Saving…" : "Save attendance"}
        </Button>
        {dirty && !saving && <span className="text-label text-ink-muted">Unsaved changes</span>}
        {roster.some(filled) && !saving && (
          <span className="text-label text-ink-muted">Absent is filled in because the parent informed you. Saving the lesson makes it final.</span>
        )}
        {ml.failed && <span role="alert" className="text-label text-status-danger-text">Could not check who was charged. Reload the page.</span>}
        {saveMsg && (
          <span data-testid="save-message" className={cn("text-body", saveMsg.kind === "ok" ? "text-status-success-text" : "text-status-danger-text")}>
            {saveMsg.text}
          </span>
        )}
      </div>
    </section>
  );
}
