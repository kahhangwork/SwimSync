"use client";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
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
      <PageHeader
        title="Make-ups"
        subtitle="A child joining another class for one lesson, to make up a missed one"
        action={<Button onClick={() => m.setBookOpen(true)}>Book a make-up</Button>}
      />

      <PastUnmarkedPanel m={m} />

      <UpcomingTable m={m} />

      <p className="mt-4 max-w-2xl text-label text-ink-muted">
        A make-up stays in the child&apos;s own kind of class — group with
        group, private with private. If the family has a prepaid package, the
        attended make-up draws from it; otherwise it bills at the child&apos;s
        own class price. To repeat a lesson with the child&apos;s <em>own</em>{" "}
        class on another day, use <strong>Extra lesson</strong> on the{" "}
        <Link href="/classes" className="font-semibold text-primary hover:underline">
          Classes
        </Link>{" "}
        page instead.
      </p>

      <BookMakeupModal m={m} />
    </div>
  );
}
