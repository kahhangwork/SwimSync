import { useState } from "react";
import { tabs, StudentDetails, type DetailProps, type Tab } from "./StudentDetails";

import { ClassName } from "@/components/ui/ClassName";
import { Drawer } from "@/components/Drawer";
import { ProgressTimeline } from "./ProgressTimeline";
import type { ActionsDrawerState } from "../domain/useActionsDrawer";
import { classTime, isUnclaimed, statusLabel } from "../domain/studentRows";
import type { EnrolledClass, StudentRow } from "../types";

export type ActionsDrawerProps = DetailProps & {
  drawer: ActionsDrawerState;
  onInvite: (s: StudentRow) => void;
  onContact: (s: StudentRow) => void;
  onRename: (s: StudentRow) => void;
  onGender: (s: StudentRow) => void;
  onDob: (s: StudentRow) => void;
  onGrade: (s: StudentRow) => void;
  onInactive: (s: StudentRow) => void;
  onActive: (s: StudentRow) => void;
  onRemove: (s: StudentRow, cls: EnrolledClass) => void;
  onAddClass: (s: StudentRow) => void;
};

export function ActionsDrawer(p: ActionsDrawerProps) {
  const [tab, pick] = useState<Tab>("Profile");
  const { drawerFor, drawerReferral } = p.drawer;
  const act = (fn: (s: StudentRow) => void) => () => {
    const s = drawerFor!;
    p.drawer.close();
    fn(s);
  };
  return (
    <Drawer
      open={drawerFor !== null}
      onClose={p.drawer.close}
      title={drawerFor?.full_name ?? "Actions"}
      subtitle={
        drawerFor ? [statusLabel(drawerFor), drawerFor.level_label].filter(Boolean).join(" · ") : undefined
      }
    >
      {drawerFor && (
        <div className="space-y-5 text-body">
          <div className="flex justify-between gap-1 border-b border-border">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => pick(t)}
                className="border-b-2 border-transparent px-1 py-2 text-body-secondary font-medium text-ink-secondary aria-pressed:border-primary aria-pressed:text-primary"
              >
                {t}
              </button>
            ))}
          </div>
          <StudentDetails {...p} tab={tab} student={drawerFor} />
          {tab === "Family" && (
            <div className="space-y-2">
              {!p.readOnly && (
                <>
                  {drawerFor.is_active && isUnclaimed(drawerFor) && (
                    <button
                      onClick={act(p.onInvite)}
                      className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-left text-body font-semibold text-ink hover:bg-ground disabled:bg-status-neutral-bg disabled:text-ink-muted"
                    >
                      Invite parent
                    </button>
                  )}
                  <button
                    onClick={act(p.onContact)}
                    className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
                  >
                    Contact details
                  </button>
                </>
              )}
              {p.showPackages && (
                <>
                  {drawerReferral && (drawerReferral.referred || drawerReferral.brought > 0) && (
                    <a
                      href="/referrals"
                      className="block rounded-control border border-border bg-ground px-3 py-2 text-label text-ink-secondary hover:bg-selected"
                    >
                      {drawerReferral.referred ? "Referred by a friend" : ""}
                      {drawerReferral.referred && drawerReferral.brought > 0 ? " · " : ""}
                      {drawerReferral.brought > 0
                        ? `Referred ${drawerReferral.brought} ${drawerReferral.brought === 1 ? "friend" : "friends"}`
                        : ""}
                      <span className="text-primary"> → Referrals</span>
                    </a>
                  )}
                </>
              )}
            </div>
          )}
          {tab === "Profile" && !p.readOnly && (
            <div className="space-y-2">
              <button
                onClick={act(p.onRename)}
                className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
              >
                Rename
              </button>
              <button
                onClick={act(p.onGender)}
                className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
              >
                {drawerFor.gender === null ? "Set gender (not recorded)" : "Gender"}
              </button>
              <button
                onClick={act(p.onDob)}
                className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
              >
                {drawerFor.date_of_birth === null ? "Set date of birth (not recorded)" : "Date of birth"}
              </button>
            </div>
          )}
          {tab === "Swimming" && (
            <div className="space-y-4">
              {!p.readOnly && (
                <>
                  <button
                    onClick={act(p.onGrade)}
                    className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
                  >
                    Grade skills
                  </button>
                </>
              )}
              {drawerFor.is_active && (
                <div>
                  <h3 className="mb-2 text-label font-semibold uppercase tracking-wide text-ink-muted">
                    Classes
                  </h3>
                  <div className="space-y-2">
                    {drawerFor.classes.length === 0 ? (
                      <p className="text-body text-ink-muted">Not in any class yet.</p>
                    ) : (
                      drawerFor.classes.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-control border border-border px-3 py-2"
                        >
                          <span className="text-body text-ink-secondary">
                            <ClassName title={classTime(c)} colour={p.classColour?.(c.id)} />
                            {c.coach_name ? <span className="text-ink-muted"> · {c.coach_name}</span> : null}
                          </span>
                          {!p.readOnly && (
                            <button
                              onClick={act((s) => p.onRemove(s, c))}
                              aria-label={`Remove ${drawerFor.full_name} from ${c.title}`}
                              className="rounded-control border border-border-strong bg-surface px-2 py-1 text-label font-semibold text-status-danger-text hover:bg-status-danger-bg"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))
                    )}
                    {!p.readOnly && (
                      <button
                        onClick={act(p.onAddClass)}
                        className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-left text-body font-semibold text-ink hover:bg-ground disabled:bg-status-neutral-bg disabled:text-ink-muted"
                      >
                        + Add class
                      </button>
                    )}
                  </div>
                </div>
              )}
              <ProgressTimeline key={drawerFor.id} studentId={drawerFor.id} readOnly={p.readOnly} />
            </div>
          )}
          {tab === "Account" && !p.readOnly && (
            <div className="space-y-2">
              {!drawerFor.is_active && (
                <button
                  onClick={act(p.onActive)}
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-left text-body font-semibold text-ink hover:bg-ground"
                >
                  Set active
                </button>
              )}
              {drawerFor.is_active && (
                <button
                  onClick={act(p.onInactive)}
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-left text-body font-semibold text-status-danger-text hover:bg-status-danger-bg disabled:bg-status-neutral-bg disabled:text-ink-muted"
                >
                  Set inactive
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
