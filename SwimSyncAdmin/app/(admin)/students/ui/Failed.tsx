export function Failed({ children, onRetry }: { children: React.ReactNode; onRetry: () => Promise<void> }) {
  return (
    <p role="alert" className="mb-3 text-status-danger-text">
      {children}{" "}
      <button type="button" className="font-semibold text-primary hover:underline" onClick={() => onRetry()}>Retry</button>
    </p>
  );
}
