"use client";


import { PageHeader } from "@/components/PageHeader";
import { ListCount } from "@/components/ListCount";
import { usePageCount } from "@/components/usePageCount";
import { Button } from "@/components/Button";
import { useLevels } from "./domain/useLevels";
import { LevelsTable } from "./ui/LevelsTable";
import { LevelFormModal } from "./ui/LevelFormModal";
import { RemoveLevelModal } from "./ui/RemoveLevelModal";
import { GradeScaleModal } from "./ui/GradeScaleModal";

export default function LevelsPage() {
  const lv = useLevels();
  const count = usePageCount(lv.levels.length, { loading: lv.loading, failed: lv.loadFailed });

  return (
    <div>
      <PageHeader title="Swimming Levels" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {lv.gradeScale.length > 0 && (
          <p className="text-label text-ink-muted">
            Grades:{" "}
            <span className="font-medium text-ink-secondary">
              {lv.gradeScale.map((g) => g.label).join(" → ")}
            </span>
          </p>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => { lv.setScaleError(null); lv.setScaleOpen(true); }}>
            Grading scale
          </Button>
          <Button onClick={lv.openCreate}>Add level</Button>
        </div>
      </div>

      <ListCount className="mb-2" noun="levels" total={count} />

      <LevelsTable l={lv} />

      <LevelFormModal l={lv} />

      <RemoveLevelModal l={lv} />

      <GradeScaleModal l={lv} />
    </div>
  );
}
