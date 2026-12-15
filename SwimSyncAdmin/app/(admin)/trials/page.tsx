"use client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { useTrials } from "./domain/useTrials";
import { UnpricedNotice } from "./ui/UnpricedNotice";
import { PastUnmarkedPanel } from "./ui/PastUnmarkedPanel";
import { UpcomingTable } from "./ui/UpcomingTable";
import { TrialPricesSection } from "./ui/TrialPricesSection";
import { BookTrialModal } from "./ui/BookTrialModal";
import { ConvertTrialModal } from "./ui/ConvertTrialModal";


export default function TrialsPage() {
  const t = useTrials();

  if (t.loading) {
    return <p className="text-body text-ink-muted">Loading…</p>;
  }

  return (
    <div>
      <PageHeader
        title="Trials"
        subtitle="A child trying one lesson, before they join a class"
        action={<Button onClick={() => t.setBookOpen(true)}>Book a trial</Button>}
      />

      <UnpricedNotice t={t} />

      <PastUnmarkedPanel t={t} />

      <UpcomingTable t={t} />

      <TrialPricesSection t={t} />

      <BookTrialModal t={t} />

      <ConvertTrialModal t={t} />
    </div>
  );
}
