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
      <PageHeader title="Make-ups" help={{ about: "make-ups", text: "An attended make-up uses eligible package credit. Otherwise the child’s usual class rate applies." }} />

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
