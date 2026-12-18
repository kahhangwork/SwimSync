import type { TenantInfo } from "../types";

type Props = {
  tenant: TenantInfo;
  editingName: boolean;
  setEditingName: (v: boolean) => void;
  nameDraft: string;
  setNameDraft: (v: string) => void;
  savingName: boolean;
  handleSaveName: () => void;
  regenerating: boolean;
  handleRegenerate: () => void;
  canEdit?: boolean;
};

export function BusinessCard({
  tenant,
  editingName,
  setEditingName,
  nameDraft,
  setNameDraft,
  savingName,
  handleSaveName,
  regenerating,
  handleRegenerate,
  canEdit = true,
}: Props) {
  return (
    <div className="max-w-3xl rounded-card border border-border bg-surface">
      <div className="flex min-h-[3.75rem] flex-wrap items-center gap-2 border-b border-divider px-4 py-3">
        {editingName ? (
          <>
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="h-9 rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary"
              placeholder="Business name"
            />
            <button
              onClick={handleSaveName}
              disabled={savingName}
              className="text-body font-medium text-primary underline underline-offset-2 disabled:text-ink-muted"
            >
              {savingName ? "Saving…" : "Save"}
            </button>
            <button
              onClick={() => setEditingName(false)}
              className="text-body text-primary"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <span className="text-headline font-semibold text-ink">
              {tenant.display_name}
            </span>
            {canEdit && (
            <button
              onClick={() => {
                setNameDraft(tenant.display_name);
                setEditingName(true);
              }}
              className="text-label font-medium text-primary underline underline-offset-2"
            >
              Rename
            </button>
            )}
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 p-4">
        <div>
          <p className="text-body font-medium text-ink-secondary">
            Parent join code
          </p>
          <p className="mt-1 text-[2.25rem] font-semibold leading-tight tracking-wide tabular-nums text-ink">
            {tenant.join_code}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <button
              onClick={handleRegenerate}
              disabled={regenerating}
              className="h-9 rounded-control border border-border-strong bg-surface px-4 text-body font-semibold text-ink hover:bg-ground disabled:bg-status-neutral-bg disabled:text-ink-muted"
            >
              {regenerating ? "Generating…" : "Generate a new code"}
            </button>
            <p className="text-label font-normal text-ink-muted">
              The old code stops working. Families who already joined stay.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
