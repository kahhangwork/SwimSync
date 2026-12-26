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
  const cost = useLessonCost(l, family);
  return (
    <Sheet title={shortDay(l.date)} sub={`${l.child}, ${l.title}`} onClose={sheets.close}>
      <KeyValue name="Attendance" value={markOf(l.status).label} />
      <KeyValue name="Coach" value={l.coach} />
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
