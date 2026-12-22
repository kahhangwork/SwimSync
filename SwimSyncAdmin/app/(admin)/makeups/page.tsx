"use client";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { usePermissions } from "@/components/PermissionsProvider";
import { useMakeups } from "./domain/useMakeups";
import { PastUnmarkedPanel } from "./ui/PastUnmarkedPanel";
import { UpcomingTable } from "./ui/UpcomingTable";
import { BookMakeupModal } from "./ui/BookMakeupModal";


export default function MakeupsPage() {
  const m = useMakeups();
  const canBook = usePermissions().perms.levels.operations === "edit";

  return (
    <div>
      <PageHeader title="Make-ups" />
      <p className="mb-4 text-body text-ink-secondary">
        An attended make-up uses eligible package credit. Without credit, the child pays the usual rate for their home class.
      </p>

      {m.loading && <p>Loading…</p>}
      {m.loadFailed && <p role="alert">Could not load make-ups. <button type="button" onClick={() => m.retry()}>Retry</button></p>}
      {m.pickerFailed && <p role="alert">Could not load booking choices. <button type="button" onClick={() => m.retryPicker()}>Retry</button></p>}
      {m.cancelError && <p role="alert">{m.cancelError}</p>}
      <fieldset className="min-w-0" hidden={m.loading || m.loadFailed} disabled={m.cancelling || m.bookBusy}>
        <PastUnmarkedPanel m={m} />
        <UpcomingTable m={m} canBook={canBook} />
      </fieldset>

      <p className="mt-4 max-w-2xl text-label text-ink-muted">
        Choose the same class type. For another date with the same class, use <strong>Extra lesson</strong> on{" "}
        <Link href="/classes" className="font-semibold text-primary hover:underline">
          Classes
        </Link>.
      </p>

      <BookMakeupModal m={m} />
    </div>
  );
}
