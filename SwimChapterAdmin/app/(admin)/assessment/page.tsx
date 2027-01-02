"use client";


import { PageHeader } from "@/components/PageHeader";
import { useAssessmentIndex } from "./domain/useAssessmentIndex";
import { SinceControl } from "./ui/SinceControl";
import { ClassChecklist } from "./ui/ClassChecklist";

export default function AssessmentIndexPage() {
  const a = useAssessmentIndex();

  return (
    <div>
      <PageHeader title="Assessment" />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-4">
      <SinceControl since={a.since} setSince={a.setSince} />

      {a.error ? (
        <div className="order-2 w-full rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          Could not load the class list: {a.error.replace(/\.+$/, "")}. Nothing here is a count you can
          trust until this succeeds — reload before assessing.{" "}
          <button type="button" className="underline" onClick={() => void a.retry()}>Retry</button>
        </div>
      ) : null}

      {!a.loading && !a.error ? (
        <p className="-order-1 w-full text-body text-ink-secondary">
          {a.outstanding === 0
            ? `Every active class is fully assessed for this round.`
            : `${a.outstanding} of ${a.rows.length} ${
                a.rows.length === 1 ? "class" : "classes"
              } still to assess.`}
        </p>
      ) : null}

      {!a.error && <ClassChecklist rows={a.rows} loading={a.loading} since={a.since} today={a.today} />}
      </div>
    </div>
  );
}
