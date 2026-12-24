import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import { ClassOptions, IdenticalClassesNotice } from "@/components/ClassOptions";
import { Modal } from "@/components/Modal";
import { formatSgDate } from "@/lib/lessonDates";
import type { ClassChoice } from "@/lib/classChoices";
import type { AttendanceRow } from "../types";

type Props = {
  makeupRow: AttendanceRow | null;
  makeupHome: ClassChoice | undefined;
  makeupHosts: ClassChoice[];
  mkHost: string;
  mkDate: string;
  mkBusy: boolean;
  mkError: string | null;
  onClose: () => void;
  onHost: (id: string) => void;
  onDate: (d: string) => void;
  datesFor: (classId: string) => string[];
  onBook: () => void;
};

export function MakeupModal({
  makeupRow,
  makeupHome,
  makeupHosts,
  mkHost,
  mkDate,
  mkBusy,
  mkError,
  onClose,
  onHost,
  onDate,
  datesFor,
  onBook,
}: Props) {
  return (
    <Modal title="Book a make-up" open={makeupRow !== null} onClose={onClose}>
      {makeupRow && (
        <div className="space-y-4">
          <p className="text-body text-ink-secondary">
            Make up <strong>{makeupRow.student_name}</strong>&apos;s missed{" "}
            <strong>{makeupHome?.label ?? makeupRow.class_title}</strong> lesson on{" "}
            {formatSgDate(makeupRow.session_date)} by guesting them into another
            class of the same kind.
          </p>
          <IdenticalClassesNotice choices={makeupHome ? [makeupHome] : []} />

          <label className="block">
            <span className="text-label font-semibold text-ink-secondary">Host class</span>
            <select
              value={mkHost}
              onChange={(e) => {
                onHost(e.target.value);
                onDate("");
              }}
              className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
            >
              <option value="">Choose a class…</option>
              <ClassOptions choices={makeupHosts} />
            </select>
            {makeupHosts.length === 0 && (
              <span className="mt-1 block text-label text-status-warning-text">
                No other class of this kind to host the make-up. Create one, or
                book it from the Make-ups page.
              </span>
            )}
          </label>
          <IdenticalClassesNotice choices={makeupHosts} />

          <div className="block">
            <label htmlFor="makeup-host-date" className="text-label font-semibold text-ink-secondary">Lesson</label><InfoTip about="Host lesson" text="Only scheduled days for this class are available." />
            <select id="makeup-host-date"
              value={mkDate}
              onChange={(e) => onDate(e.target.value)}
              disabled={!mkHost}
              className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body disabled:bg-ground"
            >
              <option value="">{mkHost ? "Choose a date…" : "Choose a class first"}</option>
              {datesFor(mkHost).map((d) => (
                <option key={d} value={d}>
                  {formatSgDate(d)}
                </option>
              ))}
            </select>
          </div>

          {mkError && (
            <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
              {mkError}
            </p>
          )}

          <Button className="w-full" disabled={mkBusy || !mkHost || !mkDate} onClick={onBook}>
            {mkBusy ? "Booking…" : "Book the make-up"}
          </Button>
        </div>
      )}
    </Modal>
  );
}
