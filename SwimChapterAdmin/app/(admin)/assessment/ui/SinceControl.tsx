import { InfoTip } from "@/components/ui/InfoTip";
import { todayInSg } from "@/lib/lessonDates";

export function SinceControl(p: { since: string; setSince: (v: string) => void }) {
  return (
    <div className="order-1 ml-auto flex items-center">
      <label className="flex items-center gap-2 text-body text-ink-secondary">
        Assessing since
        <input
          type="date"
          value={p.since}
          onChange={(e) => p.setSince(e.target.value || todayInSg())}
          className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body text-ink"
        />
      </label>
      <InfoTip about="the assessment date" text="Grades from this date count towards this round. Earlier grades appear in grey with their dates." />
    </div>
  );
}
