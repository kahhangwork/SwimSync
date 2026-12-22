import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useBacklogTable } from "../domain/useBacklogTable";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { formatSgStamp } from "@/lib/lessonDates";
import {
  backlogRowFunding,
  drawResultText,
  lessonCount,
  LESSONS_CHANGED,
  type BacklogColumn,
  type BacklogWindow,
} from "../domain/backlogDraw";
import type { BacklogDraw } from "../domain/useBacklogDraw";

const columns = [
  { key: "session_date", label: "Date" }, { key: "student_name", label: "Student" },
  { key: "class_title", label: "Class" }, { key: "funding", label: "Funding" },
] satisfies { key: BacklogColumn; label: string }[];

const DM: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

const between = ({ after, through }: BacklogWindow) =>
  `after ${after && formatSgStamp(after, DM)} and up to ${through && formatSgStamp(through, DM)}`;

export function BacklogDrawModal({ form }: { form: BacklogDraw }) {
  const { backlog, drawing, dismiss } = form;
  if (!backlog) return null;
  const since = backlog.source === "extension"
    ? between(backlog.window)
    : <>since <strong>{backlog.packageName}</strong>&rsquo;s start date</>;
  return (
    <Modal open onClose={dismiss} dismissDisabled={drawing} title="Lessons already marked" size="lg">
      {backlog.initialPage.summary.total === 0 ? (
        <>
          <p className="text-body text-ink-secondary" data-testid="backlog-empty">
            Nothing to draw. No lesson marked {since} is waiting
            — each one is already drawn from a package, billed, or outside what
            this package covers.
          </p>
          <div className="mt-4 flex justify-end">
            <Button onClick={dismiss}>Close</Button>
          </div>
        </>
      ) : (
        <Preview key={backlog.packageId + ":" + backlog.version} form={form} backlog={backlog} />
      )}
    </Modal>
  );
}

function Preview({ form, backlog }: { form: BacklogDraw; backlog: NonNullable<BacklogDraw["backlog"]> }) {
  const { drawing, draw, recheck, dismiss } = form;
  const s = backlog.initialPage.summary;
  const list = useBacklogTable(backlog.packageId, backlog.window, backlog.initialPage);
  const { query, pending, page } = list;
  const payable = s.thisPackage + s.otherPackage > 0;
  const narrowed = !!query.search || Object.keys(query.filters).length > 0;

  const stale = backlog.stale ?? (list.changed ? LESSONS_CHANGED : null);

  if (backlog.drawn !== null || stale) {
    return (
      <>
        {backlog.drawn !== null ? (
          <p className="text-body font-medium text-status-success-text" data-testid="backlog-drawn">
            {drawResultText(backlog.drawn)}
          </p>
        ) : (
          <p role="alert" className="text-body text-status-danger-text">
            {stale}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          {backlog.drawn === null && (
            <Button variant="outline" onClick={recheck} disabled={drawing}>
              {drawing ? "Checking…" : "Check again"}
            </Button>
          )}
          <Button onClick={dismiss} disabled={drawing}>Close</Button>
        </div>
      </>
    );
  }

  return (
    <>
      {backlog.source === "extension" && backlog.window.after && backlog.window.through ? (
        <p className="text-body text-ink-secondary">
          Extended <strong>{backlog.packageName}</strong> to{" "}
          <strong>{formatSgStamp(backlog.window.through, DM)}</strong>.{" "}
          {lessonCount(s.total)} marked {between(backlog.window)}{" "}
          {s.total === 1 ? "hasn't" : "haven't"} been drawn from a package
          or billed yet.
        </p>
      ) : backlog.source === "check" ? (
        <p className="text-body text-ink-secondary">
          {lessonCount(s.total)} marked since{" "}
          <strong>{backlog.packageName}</strong>&rsquo;s start date{" "}
          {s.total === 1 ? "hasn't" : "haven't"} been drawn from a package
          or billed yet.
        </p>
      ) : (
        <p className="text-body text-ink-secondary">
          <strong>{backlog.packageName}</strong> is active.{" "}
          {lessonCount(s.total)} since its start date{" "}
          {s.total === 1 ? "was" : "were"} marked before it was, and{" "}
          {s.total === 1 ? "hasn't" : "haven't"} been billed yet.
        </p>
      )}
      <ul className="mt-2 space-y-0.5 text-label text-ink-secondary" data-testid="backlog-summary">
        {s.thisPackage > 0 && <li>{lessonCount(s.thisPackage)} from this package</li>}
        {s.otherPackage > 0 && <li>{lessonCount(s.otherPackage)} from another package of the family</li>}
        {s.adhoc > 0 && <li>{lessonCount(s.adhoc)} no package can cover — these stay ad-hoc</li>}
      </ul>

      <fieldset disabled={drawing} className="mt-3 min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search lessons" placeholder="Search lessons…"
            className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body text-ink"
            value={query.search} onChange={event => list.change({ search: event.target.value })} />
          <TableFilters columns={columns} filters={query.filters} loadChoices={list.loadChoices}
            narrowed={narrowed} onChange={list.setFilters} onClear={list.clearAll} />
        </div>
        <div className="min-h-5">
          <ListCount noun="lessons" total={pending || list.error ? undefined : s.total}
            shown={page?.total} narrowed={narrowed} />
        </div>
        <Table className="max-h-56 [&_td]:px-2 [&_th]:px-2">
          <Thead>
            {columns.map(column =>
              <Th key={column.key} sort={list.sort} sortKey={column.key}>{column.label}</Th>
            )}
          </Thead>
          <Tbody>
            {pending ? <Tr><Td colSpan={4}>Loading…</Td></Tr>
              : list.error ? null
              : !page?.total ? <Tr><Td colSpan={4}>No matching lessons.</Td></Tr>
              : page.rows.map(r => (
                <Tr key={r.id}>
                  <Td>{formatSgStamp(r.session_date, DM)} · {r.start_time.slice(0, 5)}</Td>
                  <Td>{r.student_name}</Td>
                  <Td>{r.class_title}</Td>
                  <Td>{backlogRowFunding(r)}</Td>
                </Tr>
              ))}
          </Tbody>
        </Table>
        {list.error ? (
          <div role="alert" className="text-body text-status-danger-text">
            Could not load lessons. <Button variant="ghost" onClick={list.reload}>Retry</Button>
          </div>
        ) : (
          <TablePager offset={query.offset} limit={query.limit} total={list.total}
            disabled={pending} pending={pending} onOffset={list.setOffset} />
        )}
      </fieldset>

      {backlog.error && (
        <p className="mt-3 text-body text-status-danger-text" role="alert">{backlog.error}</p>
      )}
      <p className="mt-3 text-body text-ink">
        {!payable ? "No package has a lesson left to pay for these, so there is nothing to draw." :
          s.total === 1 ? "Draw applies to this lesson even when hidden." :
          `Draw applies to all ${lessonCount(s.total)}, including hidden rows.`}
      </p>
      {list.choiceError && (
        <p className="mt-2 text-body text-status-danger-text" role="alert">
          Could not verify filter choices. Retry the filter, or{" "}
          <Button variant="ghost" onClick={recheck} disabled={drawing}>check these lessons again</Button>
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={dismiss} disabled={drawing}>
          Keep as ad-hoc
        </Button>
        {payable && (
          <Button onClick={draw} disabled={drawing || pending || !!list.error || list.choiceError || list.choosing || !page}>
            {drawing ? "Drawing…" : "Draw from package"}
          </Button>
        )}
      </div>
      <p className="mt-2 text-label text-ink-muted">
        Keep as ad-hoc bills them at the next run. Lessons already invoiced
        are never listed — the family pays that invoice.
      </p>
    </>
  );
}
