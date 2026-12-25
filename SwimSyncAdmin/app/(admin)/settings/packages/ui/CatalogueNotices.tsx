import { Button } from "@/components/Button";

export function CatalogueNotices({
  error,
  choicesFailed,
  chargingFailed,
  loading,
  reload,
}: {
  error: string | null;
  choicesFailed: boolean;
  chargingFailed: boolean;
  loading: boolean;
  reload: () => Promise<void>;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text"
        >
          {error}
        </p>
      )}
      {choicesFailed && (
        <div role="alert" className="mb-4 text-body text-status-danger-text">
          Could not load the class types and referral discount for a new package.{" "}
          <Button variant="ghost" onClick={reload} disabled={loading}>Retry</Button>
        </div>
      )}
      {chargingFailed && (
        <div role="alert" className="mb-4 text-body text-status-danger-text">
          Couldn&rsquo;t check whether you charge for missed lessons. If you don&rsquo;t, packages with no end date aren&rsquo;t on sale.{" "}
          <Button variant="ghost" onClick={reload} disabled={loading}>Retry</Button>
        </div>
      )}
    </>
  );
}
