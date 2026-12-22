"use client";

import Link from "next/link";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { LeaveGuard } from "./LeaveGuard";
import type { SettingsFormModel } from "./useSettingsForm";

export function SettingsForm({
  form,
  wide,
  usedIn,
  notes,
  children,
}: {
  form: SettingsFormModel;
  wide?: boolean;
  usedIn?: { href: string; label: string };
  notes?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (form.status === "loading") return <p className="text-body text-ink-muted">Loading…</p>;
  if (form.status === "failed") {
    return (
      <p role="alert" className="text-body text-status-danger-text">
        Could not load these settings.{" "}
        <button type="button" className="font-semibold text-primary" onClick={() => form.retry()}>Retry</button>
      </p>
    );
  }

  return (
    <>
      <div className={wide ? undefined : "max-w-3xl"}>
        {usedIn && (
          <p className="mb-4 text-body text-ink-secondary">
            Used in <Link href={usedIn.href} className="text-primary underline">{usedIn.label}</Link>
          </p>
        )}
        <fieldset disabled={!form.canEdit || form.saving} className="min-w-0 space-y-4">{children}</fieldset>
        {notes && <div className="mt-4 space-y-4">{notes}</div>}
      </div>

      {(form.dirty || form.done || form.problem) && (
        <div
          data-testid="save-bar"
          className="sticky -bottom-4 z-20 -mx-4 mt-6 flex flex-wrap items-center gap-3 border-t border-border-strong bg-surface px-4 py-3 min-[800px]:-bottom-8 min-[800px]:-mx-8 min-[800px]:px-8"
        >
          {form.problem ? (
            <p role="alert" className="text-body text-status-danger-text">{form.problem}</p>
          ) : (
            <p role="status" className="text-body font-semibold text-ink">{form.dirty ? "Unsaved changes" : "Saved"}</p>
          )}
          {form.dirty && (
            <div className="ml-auto flex gap-2">
              <Button variant="outline" disabled={form.saving} onClick={form.discard}>Discard</Button>
              <Button disabled={form.saving} onClick={form.save}>{form.saving ? "Saving…" : "Save changes"}</Button>
            </div>
          )}
        </div>
      )}

      <LeaveGuard dirty={form.dirty} saving={form.saving} onSave={form.save} onDiscard={form.discard} />

      <Modal
        title="Someone else changed this"
        open={form.clashes !== null}
        onClose={form.closeClashes}
        dismissDisabled={form.saving}
      >
        <p className="mb-3 text-body text-ink-secondary">Your change below was not saved. Choose which value to keep.</p>
        <dl className="mb-4 divide-y divide-divider rounded-card border border-border">
          {form.clashes?.map((c) => (
            <div key={c.name} className="px-4 py-3 text-body">
              <dt className="font-medium text-ink">{c.name}</dt>
              <dd className="text-ink-secondary">Saved now: {c.theirs}</dd>
              <dd className="text-ink-secondary">Yours: {c.mine}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => form.settle("theirs")}>Keep what is saved</Button>
          <Button onClick={() => form.settle("mine")}>Save mine</Button>
        </div>
      </Modal>
    </>
  );
}
