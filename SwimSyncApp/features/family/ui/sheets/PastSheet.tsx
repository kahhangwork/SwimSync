import React from "react";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import type { Family, PastLesson } from "../../types";
import type { Sheets } from "../../domain/useSheets";
import { useLessonCost } from "../../domain/useLessonCost";
import { schoolOf } from "../../domain/family";
import { markOf, shortDay } from "../../domain/format";
import { Press } from "../bits";

export function PastSheet({ family, lesson: l, sheets }: { family: Family; lesson: PastLesson; sheets: Sheets }) {
  const names = new Map(family.children.map((c) => [c.id, c.name]));
  const cost = useLessonCost(l, names, family.today);
  return (
    <Sheet title={shortDay(l.date)} sub={`${l.child}, ${l.title}`} onClose={sheets.close}>
      <KeyValue name="Attendance" value={markOf(l.status).label} />
      <KeyValue name="Class coach" value={l.coach} />
      <KeyValue name="Cost" value={cost} last />
      {schoolOf(family, l.schoolId)?.phone ? (
        <Press
          look="plain"
          label="Something wrong? Contact the school"
          className="mt-4"
          onPress={() => sheets.show({ kind: "contact", schoolId: l.schoolId })}
        />
      ) : null}
    </Sheet>
  );
}
