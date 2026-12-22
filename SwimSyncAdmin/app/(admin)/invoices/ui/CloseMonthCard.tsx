import { InfoTip } from "@/components/ui/InfoTip";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function CloseMonthCard({ children }: { children: React.ReactNode }) {
  return (
    <section data-testid="close-month" className="mb-5 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center">
        <SectionHeading>Close the month</SectionHeading>
        <InfoTip about="manual billing" text="The month must have ended and required attendance must be marked. Each parent gets one invoice for all their children. Manual billing works even with automatic billing off and leaves the schedule unchanged." />
      </div>
      {children}
    </section>
  );
}
