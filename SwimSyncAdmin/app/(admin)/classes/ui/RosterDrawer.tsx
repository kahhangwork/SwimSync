import { InfoTip } from "@/components/ui/InfoTip";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { Drawer } from "@/components/Drawer";
import { PackageChip } from "@/components/PackageChip";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { coachLabels } from "@/lib/personLabels";
import { assignableClassShadows } from "@/lib/sessionRoster";
import { todayInSg, toSgDate, formatSgDate } from "@/lib/lessonDates";
import { formatTime } from "@/lib/utils";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { capitalize, shadowRateWarning } from "../domain/classRows";
import type { buildClassRoster } from "../domain/classRoster";
import type { ClassRow, Coach, ShadowAssignment } from "../types";

type OpenRoster = ReturnType<typeof buildClassRoster>;

export function RosterDrawer({
  drawerClass,
  onClose,
  rosterError,
  pending,
  coverageError,
  onRetry,
  shadows,
  shadowError,
  shadowBusy,
  shadowPick,
  onShadowPick,
  shadowFrom,
  onShadowFrom,
  onAssignShadow,
  onEndShadow,
  coaches,
  openRoster,
  covMap,
  onChangeStart,
  onRemove,
  onRename,
  levels,
  savingLevelFor,
  levelError,
  onSetLevel,
}: {
  drawerClass: ClassRow | null;
  onClose: () => void;
  onChangeStart: (s: { student_id: string; full_name: string; enrolled_at: string }) => void;
  onRemove: (s: { student_id: string; full_name: string }) => void;
  onRename: (s: { student_id: string; full_name: string }) => void;
  levels: { id: string; label: string }[];
  savingLevelFor: string | null;
  levelError: string | null;
  onSetLevel: (studentId: string, fullName: string, levelId: string | null, currentLevel: string | null) => void;
  rosterError: string | null;
  pending?: boolean;
  coverageError?: boolean;
  onRetry?: () => void;
  shadows: ShadowAssignment[];
  shadowError: string | null;
  shadowBusy: boolean;
  shadowPick: string;
  onShadowPick: (v: string) => void;
  shadowFrom: string;
  onShadowFrom: (v: string) => void;
  onAssignShadow: () => void;
  onEndShadow: (coachId: string) => void;
  coaches: Coach[];
  openRoster: OpenRoster;
  covMap: Map<string, StudentCoverage>;
}) {
  const labels = coachLabels(coaches);

  return (
    <Drawer
      open={drawerClass !== null}
      onClose={onClose}
      title={drawerClass?.title ?? ""}
      subtitle={
        drawerClass
          ? `${capitalize(drawerClass.day_of_week)} · ${formatTime(
              drawerClass.start_time
            )} – ${formatTime(drawerClass.end_time)} · ${
              drawerClass.location_name
            }`
          : undefined
      }
    >
      {pending ? (
        <p role="status">Loading roster…</p>
      ) : rosterError ? (
        <p className="rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
          Couldn&apos;t load the roster: {rosterError}{" "}
          <button type="button" className="underline" onClick={onRetry}>Retry</button>
        </p>
      ) : (
        <div className="space-y-8">
          {coverageError && (
            <p role="alert">Could not load package details. <button type="button" className="underline" onClick={onRetry}>Retry</button></p>
          )}
          <section>
            <h3 className="text-headline font-semibold text-ink">
              Shadow coaches
            </h3>

            {shadowError && (
              <p role="alert" className="mt-2 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
                {shadowError}
              </p>
            )}

            {shadows.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {shadows.map((sh) => (
                  <li
                    key={sh.id}
                    className="flex flex-wrap items-center gap-2 text-body"
                  >
                    <span className="font-medium text-ink">
                      {sh.coach_name}
                    </span>
                    <span className="text-label text-ink-muted">
                      {formatSgDate(sh.effective_from)} –{" "}
                      {sh.effective_to
                        ? formatSgDate(sh.effective_to)
                        : "ongoing"}
                    </span>
                    {sh.effective_to === null ? (
                      <button
                        type="button"
                        disabled={shadowBusy}
                        onClick={() => onEndShadow(sh.coach_id)}
                        className="text-label font-medium text-ink-muted underline disabled:opacity-50"
                      >
                        End
                      </button>
                    ) : (
                      <Tag tone="neutral">ended</Tag>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={shadowPick}
                onChange={(e) => onShadowPick(e.target.value)}
                className="rounded-control border border-border-strong px-2 py-1 text-body"
              >
                <option value="">Add a shadow…</option>
                {assignableClassShadows(
                  drawerClass?.coach_id ?? "",
                  shadows
                    .filter((sh) => sh.effective_to === null)
                    .map((sh) => sh.coach_id),
                  coaches.filter((c) => !c.disabled).map((c) => ({ id: c.id, name: labels.get(c.id) ?? c.full_name }))
                ).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={shadowFrom}
                onChange={(e) => onShadowFrom(e.target.value)}
                className="rounded-control border border-border-strong px-2 py-1 text-body"
                aria-label="Shadowing from"
              />
              <button
                type="button"
                disabled={shadowBusy || !shadowPick}
                onClick={onAssignShadow}
                className="rounded-control bg-primary px-3 py-1 text-body font-medium text-white disabled:opacity-50"
              >
                Add
              </button>
              <span className="text-label text-ink-muted">
                from today if left blank
              </span>
            </div>

            {shadowPick && (
              <p className="mt-2 text-label text-ink-muted">
                Paid for each lesson that runs until you end it, except any they
                are marked absent from.
              </p>
            )}

            {(() => {
              if (!shadowPick) return null;
              const picked = coaches.find((c) => c.id === shadowPick);
              const from = picked?.shadowRateFrom;
              const startsOn = shadowFrom || todayInSg();
              const warn = picked?.shadowRateUnread ? "unread" : shadowRateWarning(from, startsOn);
              if (warn === null) return null;
              return (
                <p role="status" className="mt-2 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning-text">
                  {warn === "late"
                    ? `This coach's shadow rate only starts on ${formatSgDate(from!)}, after this assignment does.`
                    : warn === "unread"
                      ? "Could not check this coach's shadow rate."
                      : "This coach has no shadow rate yet."}{" "}
                  Set one on <span className="font-medium">Coaches</span> before
                  payroll — without a rate in force the whole business&apos;s
                  payroll run will refuse rather than pay the wrong rate.
                </p>
              );
            })()}
          </section>

          <section>
            <h3 className="mb-3 text-label font-semibold uppercase tracking-wide text-ink-muted">
              Enrolled ({openRoster.enrolled.length})
            </h3>
            {levelError && (
              <p role="alert" className="mb-2 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
                {levelError}
              </p>
            )}
            {openRoster.enrolled.length === 0 ? (
              <p className="text-body text-ink-muted">
                Nobody is enrolled in this class yet.
              </p>
            ) : (
              <ul className="divide-y divide-divider">
                {openRoster.enrolled.map((s) => (
                  <li key={s.student_id} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="text-body font-medium text-ink">
                        <Person name={s.full_name} />
                        <span className="ml-1.5">
                          <PackageChip coverage={covMap.get(s.student_id)} />
                        </span>
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 pl-[2.375rem] text-label text-ink-muted">
                        {levels.length === 0 ? (
                          <span>{s.level_label ?? "No level set"}</span>
                        ) : (
                          <select
                            value={s.level_id ?? ""}
                            disabled={savingLevelFor !== null}
                            onChange={(e) =>
                              onSetLevel(s.student_id, s.full_name, e.target.value || null, s.level_id)
                            }
                            aria-label={`Level for ${s.full_name}`}
                            className="h-[1.625rem] rounded-control border border-border-strong bg-surface px-1.5 text-label text-ink focus:outline-none focus:ring-2 focus:ring-primary disabled:text-ink-muted"
                          >
                            <option value="">No level set</option>
                            {levels.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <span aria-hidden>·</span>
                        <span>
                          Joined{" "}
                          {formatSgDate(toSgDate(s.enrolled_at), {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </p>
                    </div>
                    <RowMenu label={`More actions for ${s.full_name}`}>
                      <RowMenuItem onClick={() => onRename(s)}>Rename…</RowMenuItem>
                      <RowMenuItem
                        onClick={() => onChangeStart(s)}
                        aria-label={`Change start date for ${s.full_name}`}
                      >
                        Change start date…
                      </RowMenuItem>
                      <RowMenuItem
                        destructive
                        onClick={() => onRemove(s)}
                        aria-label={`Remove ${s.full_name} from this class`}
                        className="mt-1 border-t border-divider pt-2"
                      >
                        Remove from this class…
                      </RowMenuItem>
                    </RowMenu>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {openRoster.trials.length > 0 && (
            <section>
              <div className="flex items-center mb-3">
                <h3 className="text-label font-semibold uppercase tracking-wide text-ink-muted">Trials coming up ({openRoster.trials.length})</h3>
                <InfoTip about="trial guests" text="A guest attends one lesson. Enrolling them makes attendance expected every week." />
              </div>
              <ul className="divide-y divide-divider">
                {openRoster.trials.map((t) => (
                  <li key={t.student_id} className="py-2.5">
                    <p className="text-body font-medium text-ink">
                      <Person name={t.full_name} />
                      <span className="ml-1.5">
                        <PackageChip coverage={covMap.get(t.student_id)} />
                      </span>
                    </p>
                    <p className="mt-0.5 pl-[2.375rem] text-label text-ink-muted">
                      {t.level_label ?? "No level set"} · Trial on{" "}
                      {formatSgDate(t.session_date)}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning-text">
                A trial is for one lesson only. Enrolment creates a weekly commitment. Unmarked lessons block billing for the month.
              </p>
            </section>
          )}
        </div>
      )}
    </Drawer>
  );
}
