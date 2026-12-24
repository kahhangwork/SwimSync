import { useUpdateHistory } from "../domain/useUpdateHistory";

export function UpdateHistory({ updateId, version }: { updateId: string; version: number }) {
  const state = useUpdateHistory(updateId, version);
  if (state.status === "loading") return <p className="mt-2 text-ink-muted">Loading changes…</p>;
  if (state.status === "failed") {
    return <p role="alert" className="mt-2 text-status-danger-text">Could not load the changes. Hide them and show them again to retry.</p>;
  }
  return (
    <ol data-testid="update-history" className="mt-2 divide-y divide-divider rounded-control border border-border">
      {state.lines.map((line) => (
        <li key={line.version} className="px-3 py-2">
          <p className="font-medium text-ink">{line.what}</p>
          <p className="text-body-secondary text-ink-secondary">{line.who}, {line.when}</p>
          {line.words && <p className="mt-1 whitespace-pre-wrap break-words text-ink-secondary">{line.words}</p>}
        </li>
      ))}
    </ol>
  );
}
