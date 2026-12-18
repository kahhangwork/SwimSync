
import { Drawer } from "@/components/Drawer";
import type { ActionsDrawerState } from "../domain/useActionsDrawer";
import { isUnclaimed, statusLabel } from "../domain/studentRows";
import type { EnrolledClass, StudentRow } from "../types";
import { capitalizeDay } from "@/lib/utils";

export type ActionsDrawerProps = {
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
      subtitle={drawerFor ? statusLabel(drawerFor) : undefined}
    >
      {drawerFor && (
        <div className="space-y-6 px-6 py-5">
          <div>
            <h3 className="mb-2 text-label font-semibold uppercase tracking-wide text-ink-muted">
              Parent
            </h3>
            <div className="space-y-2">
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
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-label font-semibold uppercase tracking-wide text-ink-muted">
              Student
            </h3>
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
              <button
                onClick={act(p.onGrade)}
                className="w-full rounded-control border border-border px-3 py-2 text-left text-body font-semibold text-ink-secondary hover:bg-ground"
              >
                Grade skills
              </button>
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
          </div>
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
                        {c.day ? capitalizeDay(c.day) : c.title}
                        {c.start ? ` ${c.start}` : ""}
                        {c.coach_name ? (
                          <span className="text-ink-muted"> · {c.coach_name}</span>
                        ) : null}
                      </span>
                      <button
                        onClick={act((s) => p.onRemove(s, c))}
                        aria-label={`Remove ${drawerFor.full_name} from ${c.title}`}
                        className="rounded-control border border-border-strong bg-surface px-2 py-1 text-label font-semibold text-status-danger-text hover:bg-status-danger-bg"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
                <button
                  onClick={act(p.onAddClass)}
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-left text-body font-semibold text-ink hover:bg-ground disabled:bg-status-neutral-bg disabled:text-ink-muted"
                >
                  + Add class
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
