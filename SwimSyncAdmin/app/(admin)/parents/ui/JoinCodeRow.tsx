import Link from "next/link";
import { Settings } from "lucide-react";
import { Button } from "@/components/Button";
import type { useJoinCode } from "../domain/useJoinCode";

export function JoinCodeRow({ code, failed, copy, copyCode, showSettings }: ReturnType<typeof useJoinCode>) {
  if (failed) {
    return <p role="alert" className="text-body text-status-danger-text">Could not load the join code.</p>;
  }
  if (!code) return null;
  return (
    <section data-testid="join-code" className="flex flex-wrap items-center gap-2">
      <span className="text-body text-ink-secondary">Join code</span>
      <span className="text-body font-semibold tracking-wide text-ink">{code}</span>
      <Button size="sm" variant="outline" onClick={copyCode}>{copy === "copied" ? "Copied" : "Copy"}</Button>
      {copy === "failed" && <span role="alert" className="text-label text-status-danger-text">Could not copy. Select the code and copy it.</span>}
      {showSettings && (
        <Link href="/business" aria-label="Business profile" title="Business profile" className="text-ink-muted hover:text-ink">
          <Settings aria-hidden className="h-4 w-4" />
        </Link>
      )}
    </section>
  );
}
