import { useRef } from "react";
import { Button } from "@/components/Button";
import type { useLogo } from "../domain/useLogo";

export function LogoCard({ status, url, error, working, canEdit, upload, remove, tryAgain, reload }: ReturnType<typeof useLogo>) {
  const input = useRef<HTMLInputElement>(null);

  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    return file && upload(file);
  }

  return (
    <section
      aria-label="Logo"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-card border border-border bg-surface p-4"
    >
      <div>
        <p className="text-body font-medium text-ink-secondary">Logo</p>
        {status === "loading" && <p className="mt-1 text-body text-ink-muted">Loading…</p>}
        {status === "failed" && (
          <p role="alert" className="mt-1 text-body text-status-danger-text">
            Could not load the logo.{" "}
            <button type="button" className="font-semibold text-primary" onClick={reload}>Retry</button>
          </p>
        )}
        {status === "ready" &&
          (url ? (
            <img src={url} alt="Your logo" className="mt-2 max-h-20 max-w-60 object-contain" />
          ) : (
            <p className="mt-1 text-body text-ink">No logo</p>
          ))}
        {error && (
          <p role="alert" className="mt-2 text-body text-status-danger-text">
            {error}
            {tryAgain && (
              <>
                {" "}
                <button type="button" className="font-semibold text-primary" onClick={tryAgain}>Try again</button>
              </>
            )}
          </p>
        )}
      </div>
      {canEdit && status === "ready" && (
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              aria-label="Logo file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={choose}
            />
            <Button type="button" variant="outline" disabled={working !== null} onClick={() => input.current?.click()}>
              {working === "upload" ? "Uploading…" : url ? "Replace logo" : "Upload logo"}
            </Button>
            {url && (
              <Button type="button" variant="outline" disabled={working !== null} onClick={remove}>
                {working === "remove" ? "Removing…" : "Remove logo"}
              </Button>
            )}
          </div>
          <p className="max-w-sm text-label font-normal text-ink-muted sm:text-right">
            PNG or JPG, up to 1 MB. Shown on invoice, package and credit note emails as soon as you upload it.
          </p>
        </div>
      )}
    </section>
  );
}
