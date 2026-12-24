export function Retry({ onRetry, children }: { onRetry: () => Promise<void>; children: React.ReactNode }) {
  return (
    <p role="alert" className="mb-3 text-body text-status-danger-text">
      {children}{" "}
      <button type="button" className="font-semibold text-primary hover:underline" onClick={() => onRetry()}>Retry</button>
    </p>
  );
}
