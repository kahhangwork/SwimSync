"use client";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { useMakeups } from "./domain/useMakeups";
import { PastUnmarkedPanel } from "./ui/PastUnmarkedPanel";
import { UpcomingTable } from "./ui/UpcomingTable";
import { BookMakeupModal } from "./ui/BookMakeupModal";


export default function MakeupsPage() {
  const m = useMakeups();

  if (m.loading) {
    return <p className="text-body text-ink-muted">Loading…</p>;
  }

  return (
    <div>
      <PageHeader title="Make-ups" />
      <p className="mb-4 text-body text-ink-secondary">
        An attended make-up uses eligible package credit. Without credit, the child pays the usual rate for their home class.
      </p>

      <PastUnmarkedPanel m={m} />

      <UpcomingTable m={m} />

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
