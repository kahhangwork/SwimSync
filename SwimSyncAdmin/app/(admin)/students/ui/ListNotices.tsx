export function ListNotices(p: {
  loadError: string | null;
  flash: string | null;
  onDismissFlash: () => void;
}) {
  return (
    <>
      {p.flash && (
        <div
          role="status"
          className="mb-3 flex items-center justify-between rounded-card border border-status-success-border bg-status-success-bg px-4 py-3 text-body text-status-success-text"
        >
          <span>{p.flash}</span>
          <button onClick={p.onDismissFlash} className="text-label font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {p.loadError && (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the students: {p.loadError}. The table below is incomplete
          — do not read it as the full list.
        </div>
      )}

    </>
  );
}
