import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Tag, type Tone } from "@/components/ui/Tag";
import type { ProgressUpdate, UpdateStatus } from "../domain/progressTimeline";
import type { ProgressModel } from "../domain/useProgressTimeline";
import { Failed } from "./Failed";
import { UpdateEditor } from "./UpdateEditor";
import { UpdateHistory } from "./UpdateHistory";

const STATUS: Record<UpdateStatus, { label: string; tone: Tone }> = {
  waiting: { label: "Waiting for review", tone: "info" },
  shared: { label: "Shared", tone: "success" },
  not_shared: { label: "Not shared", tone: "neutral" },
  taken_back: { label: "Taken back", tone: "neutral" },
};

type Props = { when: string; update: ProgressUpdate; progress: ProgressModel; readOnly?: boolean };

export function UpdateEntry({ when, update, progress: p, readOnly }: Props) {
  const [history, setHistory] = useState(false);
  const status = STATUS[update.status];
  const editing = p.editing?.seen.id === update.id ? p.editing : null;
  const takingBack = p.takingBack === update.id;
  const locked = p.busy || p.editing !== null || p.takingBack !== null;

  if (p.unread.includes(update.id)) {
    return (
      <>
        <p className="text-body-secondary text-ink-secondary">{when}</p>
        {p.refreshFailed ? (
          <Failed onRetry={p.reload}>Your change was saved, but the list could not be refreshed. Retry to see what the parent sees now.</Failed>
        ) : (
          <p role="status" className="text-ink-muted">Saved. Loading the latest…</p>
        )}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-secondary text-ink-secondary">{when}</p>
        <Tag tone={status.tone}>{status.label}</Tag>
      </div>
      {!editing && <p className="mt-1 whitespace-pre-wrap break-words text-ink">{update.words}</p>}
      {update.original && (
        <div className="mt-2 rounded-control border border-border bg-ground px-3 py-2">
          <p className="text-label font-medium text-ink-muted">The coach&apos;s own words</p>
          <p className="whitespace-pre-wrap break-words text-ink-secondary">{update.original}</p>
        </div>
      )}
      {p.problem?.id === update.id && <p role="alert" className="mt-2 text-status-danger-text">{p.problem.message}</p>}
      {editing && <UpdateEditor update={update} editing={editing} progress={p} />}
      {takingBack && (
        <div className="mt-2 rounded-card border border-border p-3">
          <p className="text-ink">Take this back? The parent will no longer see it.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="danger" disabled={p.busy} onClick={() => p.takeBack(update)}>{p.busy ? "Saving…" : "Yes, take it back"}</Button>
            <Button size="sm" variant="outline" disabled={p.busy} onClick={p.cancel}>Cancel</Button>
          </div>
        </div>
      )}
      {!editing && !takingBack && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!readOnly && update.status === "shared" && (
            <>
              <Button size="sm" variant="outline" disabled={locked} onClick={() => p.edit(update)}>Edit</Button>
              <Button size="sm" variant="danger" disabled={locked} onClick={() => p.askTakeBack(update)}>Take back</Button>
            </>
          )}
          {!readOnly && (update.status === "taken_back" || update.status === "not_shared") && (
            <Button size="sm" variant="outline" disabled={locked} onClick={() => p.edit(update)}>{update.status === "taken_back" ? "Share again" : "Share"}</Button>
          )}
          {!readOnly && update.status === "waiting" && (
            <Link href="/progress" className="text-label font-semibold text-primary hover:underline">Check it in Progress updates</Link>
          )}
          <Button size="sm" variant="ghost" aria-expanded={history} onClick={() => setHistory(!history)}>
            {history ? "Hide changes" : "Show changes"}
          </Button>
        </div>
      )}
      {history && <UpdateHistory updateId={update.id} version={update.version} />}
    </>
  );
}
