"use client";


import { PageHeader } from "@/components/PageHeader";
import { ClassName } from "@/components/ui/ClassName";
import { classWhen } from "./domain/classWhen";
import { useAssessClass } from "./domain/useAssessClass";
import { ClassProgressPanel } from "./ui/ClassProgressPanel";
import { ClassGridSection } from "./ui/ClassGridSection";

export default function AssessClassPage() {
  const s = useAssessClass();

  return (
    <div>
      <PageHeader
        title={s.info ? <ClassName title={s.info.title} colour={s.info.colour} /> : "Assess class"}
        subtitle={s.info ? classWhen(s.info) : undefined}
        back={{ href: `/assessment?since=${s.since}`, label: "All classes" }}
      />

      <ClassProgressPanel since={s.since} setSince={s.setSince} progress={s.progress} pct={s.pct} />

      <ClassGridSection s={s} />
    </div>
  );
}
