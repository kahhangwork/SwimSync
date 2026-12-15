
import type { Dispatch, SetStateAction } from "react";

type NewBiz = {
  businessName: string;
  adminName: string;
  adminEmail: string;
  adminEmailConfirm: string;
  isCoach: boolean;
};

export function NewBusinessForm({
  newBiz,
  setNewBiz,
  newBizError,
  creating,
  onSubmit,
  onCancel,
}: {
  newBiz: NewBiz;
  setNewBiz: Dispatch<SetStateAction<NewBiz>>;
  newBizError: string | null;
  creating: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}) {
  return (
                  <form
            onSubmit={onSubmit}
            className="mb-4 rounded-card border border-border bg-ground p-4"
          >
            <h3 className="text-body font-semibold text-ink">
              Create a business
            </h3>
            <p className="mt-1 text-label text-ink-secondary">
              This creates the business and emails its admin a link to set their
              password. The business is live — and its join code works — as soon
              as it is created.
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-label font-medium text-ink-secondary mb-1">
                  Business name
                </label>
                <input
                  value={newBiz.businessName}
                  onChange={(e) =>
                    setNewBiz({ ...newBiz, businessName: e.target.value })
                  }
                  placeholder="Dolphin Swim Academy"
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body"
                />
              </div>
              <div>
                <label className="block text-label font-medium text-ink-secondary mb-1">
                  Admin&apos;s name
                </label>
                <input
                  value={newBiz.adminName}
                  onChange={(e) =>
                    setNewBiz({ ...newBiz, adminName: e.target.value })
                  }
                  placeholder="Marcus Tan"
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body"
                />
              </div>
              <div>
                <label className="block text-label font-medium text-ink-secondary mb-1">
                  Admin&apos;s email
                </label>
                <input
                  type="email"
                  value={newBiz.adminEmail}
                  onChange={(e) =>
                    setNewBiz({ ...newBiz, adminEmail: e.target.value })
                  }
                  placeholder="marcus@example.com"
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body"
                />
              </div>
              <div>
                <label className="block text-label font-medium text-ink-secondary mb-1">
                  Confirm email
                </label>
                <input
                  type="email"
                  value={newBiz.adminEmailConfirm}
                  onChange={(e) =>
                    setNewBiz({
                      ...newBiz,
                      adminEmailConfirm: e.target.value,
                    })
                  }
                  placeholder="marcus@example.com"
                  className="w-full rounded-control border border-border-strong bg-surface px-3 py-2 text-body"
                />
              </div>
            </div>

            <label className="mt-3 flex items-center gap-2 text-body text-ink-secondary">
              <input
                type="checkbox"
                checked={newBiz.isCoach}
                onChange={(e) =>
                  setNewBiz({ ...newBiz, isCoach: e.target.checked })
                }
                className="rounded-control border-border-strong"
              />
              This person also teaches (give them a coach account too)
            </label>

            {newBizError && (
              <p className="mt-3 rounded-card bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
                {newBizError}
              </p>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="submit"
                disabled={creating}
                className="rounded-control bg-primary px-4 py-2 text-body font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
              >
                {creating ? "Creating…" : "Create & invite"}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-control border border-border bg-surface px-4 py-2 text-body font-medium text-ink-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
  );
}
