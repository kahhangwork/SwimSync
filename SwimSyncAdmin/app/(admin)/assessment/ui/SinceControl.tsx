import { InfoTip } from "@/components/ui/InfoTip";
import { todayInSg } from "@/lib/lessonDates";

export function SinceControl(p: { since: string; setSince: (v: string) => void }) {
  return (
    <div className="mb-6 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">
            Assessing since
          </span>
          <input
            type="date"
            value={p.since}
            onChange={(e) => p.setSince(e.target.value || todayInSg())}
            className="mt-1 block rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </label>
        <InfoTip about="the assessment date" text="Grades from this date count towards this round. Earlier grades appear in grey with their dates." />
      </div>
    </div>
  );
}
