"use client";


import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { useAssessClass } from "./domain/useAssessClass";
import { ClassProgressPanel } from "./ui/ClassProgressPanel";
import { ClassGridSection } from "./ui/ClassGridSection";

export default function AssessClassPage() {
  const s = useAssessClass();

  return (
    <div>
      <PageHeader
        title={s.info?.title ?? "Assess class"}
        subtitle={
          s.info
            ? `${s.info.day_of_week} ${s.info.start_time?.slice(0, 5) ?? ""}${
                s.info.location ? ` · ${s.info.location}` : ""
              }`
            : undefined
        }
        action={
          <Link
            href={`/assessment?since=${s.since}`}
            className="rounded-control border border-border-strong px-3 py-2 text-body font-semibold text-ink-secondary hover:bg-ground"
          >
            ← All classes
          </Link>
        }
      />

      <ClassProgressPanel since={s.since} setSince={s.setSince} progress={s.progress} pct={s.pct} />

      <ClassGridSection s={s} />
    </div>
  );
}
