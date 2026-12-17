"use client";


import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { useLevels } from "./domain/useLevels";
import { LevelsTable } from "./ui/LevelsTable";
import { LevelFormModal } from "./ui/LevelFormModal";
import { RemoveLevelModal } from "./ui/RemoveLevelModal";
import { GradeScaleModal } from "./ui/GradeScaleModal";

export default function LevelsPage() {
  const lv = useLevels();

  return (
    <div>
      <PageHeader title="Swimming Levels" />

      <div className="mb-4 flex gap-2">
        <Button onClick={lv.openCreate}>Add level</Button>
        <Button variant="outline" onClick={() => { lv.setScaleError(null); lv.setScaleOpen(true); }}>
          Grading scale
        </Button>
      </div>

      {lv.gradeScale.length > 0 ? (
        <p className="mb-4 text-label text-ink-muted">
          Grades:{" "}
          <span className="font-medium text-ink-secondary">
            {lv.gradeScale.map((g) => g.label).join(" → ")}
          </span>
        </p>
      ) : null}

      <LevelsTable l={lv} />

      <LevelFormModal l={lv} />

      <RemoveLevelModal l={lv} />

      <GradeScaleModal l={lv} />
    </div>
  );
}
