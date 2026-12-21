
import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { AssessmentGrid } from "@/components/AssessmentGrid";
import { todayInSg } from "@/lib/lessonDates";
import { gridVisibleWhileLoading } from "@/lib/assessment";
import { gradeWrites, type GradingState } from "../domain/useGrading";

export function GradingModal(p: { grading: GradingState; tenantId: string | null }) {
  const g = p.grading;
  return (
    <Modal
      title={g.gradingFor ? `Grade ${g.gradingFor.full_name}` : "Grade skills"}
      open={g.gradingFor !== null}
      onClose={g.closeGrading}
    >
      {g.gradeError ? (
        <div className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
          Could not load this child&apos;s skills: {g.gradeError.replace(/\.+$/, "")}. Close and try
          again — an empty list here is a failed query, not an ungraded child.
        </div>
      ) : g.gradingFor &&
        !gridVisibleWhileLoading(g.gradeLoading, g.gradeRoster[0]?.id ?? null, g.gradingFor.id) ? (
        <p className="py-6 text-center text-body text-ink-muted">Loading…</p>
      ) : p.tenantId && g.gradingFor ? (
        <div aria-busy={g.gradeLoading} className={`space-y-3${g.gradeLoading ? " pointer-events-none opacity-60" : ""}`}>
          <p className="text-body text-ink-secondary">
            Click a grade to cycle it. Changes save immediately.<InfoTip about="earlier grades" text="Older grades appear in grey with the date recorded." />
          </p>
          <AssessmentGrid
            tenantId={p.tenantId}
            roster={g.gradeRoster}
            levels={g.gradeLevels}
            scale={g.gradeScale}
            since={todayInSg()}
            compact
            onReload={(outcome, promotedTo) => g.openGrading(g.gradingFor!, outcome, promotedTo)}
            writes={gradeWrites}
          />
        </div>
      ) : null}
    </Modal>
  );
}
